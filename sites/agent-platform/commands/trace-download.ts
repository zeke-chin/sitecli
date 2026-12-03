import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { type Env, optionalEnvArg } from "@/core/env.ts";
import { CliError } from "@/core/errors.ts";
import { homePath, readSiteConfig } from "@/core/store.ts";
import { client } from "../client.ts";
import { buildLastLlmCall, type Trace } from "../last-call.ts";

const BASE = "/v1/tenant/observability/traces";
const LAST_CALL_FILE = "last_llm_call.json";

const spansSchema = z.looseObject({
  items: z.array(
    z.looseObject({
      attributes: z.record(z.string(), z.unknown()).optional(),
      start_time_ms: z.number().optional(),
    }),
  ),
});
const tracesSchema = z.object({
  items: z.array(z.looseObject({ trace_id: z.string(), start_time_ms: z.number().optional() })),
  has_more: z.boolean().optional(),
});

const NOTES = `特殊处理（不只是保存接口原始数据）:
  - 额外生成 last_llm_call.json：取全部 trace 中最后一次 LLM 调用，把属性里的 JSON 字符串解析成结构，
    含完整上下文、输出、工具定义和 calls 索引。排查 Agent 行为先看它，并先看其中的 warnings。
    没有 LLM 调用时不生成，返回的 lastLlmCall 为 null。
  - 不填 --env 时先查 QA，没有或查询失败再查线上，跳过的环境列在 skipped；登录失败则直接报错。
  - 单条 trace 下载失败不影响其他，退出码仍为 0，要检查返回的 failed 是否为空。
  - --since 30d 在线上不稳定，可能误报没有数据或返回 500，优先用 7d。

文件:
  session   <目录>/<env>/<session>/{index.json, <trace>.json, last_llm_call.json}
  --trace   <目录>/<env>/traces/{<trace>.json, <trace>.last_llm_call.json}`;

const configSchema = z.object({ tenant: z.string().min(1).default("ai-sales") });

interface Query {
  env: Env;
  tenant: string;
  since: string;
  agent?: string;
  jobs: number;
  root: string;
}

/** 实测线上 30d 的列表查询会报 500 或误返回空，所以 30d 查不到时要缩小范围再试。 */
const notFoundHint = (since: string) =>
  since === "30d"
    ? "30d 查询不稳定，可能误报没有数据，换 --since 7d 或 24h 再试"
    : "检查 ID，或用 --since 7d 放大范围";

/** 该环境里查不到目标，自动搜索时据此换下一个环境。 */
class NotFoundError extends CliError {
  constructor(what: string, { env, since }: Query) {
    super("USAGE", `${what} 在 ${env} 最近 ${since} 内没有数据`, notFoundHint(since));
  }
}

const safeName = (value: string) => value.replace(/[^\p{L}\p{N}\-_.]/gu, "_");

async function dump(path: string, data: unknown): Promise<string> {
  await writeFile(path, JSON.stringify(data, null, 2), { mode: 0o600 });
  return path;
}

async function dumpLastCall(path: string, traces: Trace[], sessionId?: string) {
  const last = buildLastLlmCall(traces, sessionId);
  return last && { file: await dump(path, last), warnings: last.warnings };
}

const fetchSpans = ({ env, tenant, since }: Query, traceId: string) =>
  client.get(
    env,
    tenant,
    `${BASE}/${encodeURIComponent(traceId)}/spans`,
    { time_range: since },
    spansSchema,
  );

async function downloadTrace(query: Query, traceId: string) {
  const data = await fetchSpans(query, traceId);
  if (data.items.length === 0) throw new NotFoundError(`trace ${traceId}`, query);
  const dir = join(query.root, query.env, "traces");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const name = safeName(traceId);
  const file = await dump(join(dir, `${name}.json`), data);
  const traces = [{ traceId, spans: data.items }];
  return {
    env: query.env,
    dir,
    traces: [{ traceId, spans: data.items.length, file }],
    failed: [],
    lastLlmCall: await dumpLastCall(join(dir, `${name}.${LAST_CALL_FILE}`), traces),
  };
}

async function listTraces({ env, tenant, since, agent }: Query, sessionId: string) {
  const items = [];
  for (let page = 1; ; page++) {
    const data = await client.get(
      env,
      tenant,
      BASE,
      {
        session_id: sessionId,
        time_range: since,
        page: String(page),
        page_size: "100",
        agent_id: agent,
      },
      tracesSchema,
    );
    items.push(...data.items);
    if (!data.has_more) break;
  }
  return items.toSorted((a, b) => (a.start_time_ms ?? 0) - (b.start_time_ms ?? 0));
}

async function downloadSession(query: Query, sessionId: string) {
  const list = await listTraces(query, sessionId);
  if (list.length === 0) {
    const filter = query.agent ? `（agent ${query.agent}）` : "";
    throw new NotFoundError(`session ${sessionId}${filter}`, query);
  }
  const dir = join(query.root, query.env, safeName(sessionId));
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await dump(join(dir, "index.json"), {
    session_id: sessionId,
    time_range: query.since,
    traces: list,
  });

  const queue = list.map((trace) => trace.trace_id);
  const downloaded: (Trace & { file: string })[] = [];
  const failed: { traceId: string; error: string }[] = [];
  const worker = async () => {
    for (let traceId = queue.shift(); traceId !== undefined; traceId = queue.shift()) {
      try {
        const data = await fetchSpans(query, traceId);
        const file = await dump(join(dir, `${safeName(traceId)}.json`), data);
        downloaded.push({ traceId, spans: data.items, file });
      } catch (error) {
        // 单条失败不影响其他，结果里列出。
        failed.push({ traceId, error: error instanceof Error ? error.message : String(error) });
      }
    }
  };
  await Promise.all(Array.from({ length: query.jobs }, worker));
  if (downloaded.length === 0) {
    throw new CliError("UPSTREAM", `${list.length} 条 trace 全部下载失败: ${failed[0]?.error}`);
  }

  const order = new Map(list.map((trace, index) => [trace.trace_id, index]));
  const position = ({ traceId }: { traceId: string }) => order.get(traceId) ?? 0;
  const traces = downloaded.toSorted((a, b) => position(a) - position(b));
  return {
    env: query.env,
    dir,
    traces: traces.map(({ traceId, spans, file }) => ({ traceId, spans: spans.length, file })),
    failed,
    lastLlmCall: await dumpLastCall(join(dir, LAST_CALL_FILE), traces, sessionId),
  };
}

export default defineCommand({
  description: "按 session 或 trace 下载完整链路到本地文件，返回文件路径",
  notes: NOTES,
  allowLarge: true,
  access: "read",
  positional: ["session"],
  args: z.object({
    session: z.string().optional().describe("session ID，与 --trace 二选一"),
    trace: z.string().optional().describe("只下载单条 trace"),
    env: optionalEnvArg,
    since: z.enum(["1h", "24h", "7d", "30d"]).default("24h").describe("最近多久，平台只支持这几档"),
    agent: z.string().optional().describe("按 agent ID 过滤 session 下的 trace"),
    tenant: z.string().optional().describe("租户 ID，默认取 config.toml，没配则为 ai-sales"),
    jobs: z.number().int().min(1).max(32).default(8).describe("并发下载数"),
    output: z.string().optional().describe("保存目录，默认在 sitecli 配置目录的 downloads 下"),
  }),
  async run({ args }) {
    const { session, trace, agent, since, jobs } = args;
    if ((session === undefined) === (trace === undefined)) {
      throw new CliError("USAGE", "session ID 和 --trace 必须且只能填一个");
    }
    if (trace !== undefined && agent !== undefined) {
      throw new CliError("USAGE", "--agent 只能和 session ID 一起用");
    }
    const tenant = args.tenant ?? (await readSiteConfig("agent-platform", configSchema)).tenant;
    const root = args.output ? resolve(args.output) : homePath("downloads", "agent-platform");
    const download = (env: Env) => {
      const query = { env, tenant, since, agent, jobs, root };
      return trace === undefined
        ? downloadSession(query, session ?? "")
        : downloadTrace(query, trace);
    };
    if (args.env) return download(args.env);

    const skipped: { env: Env; error: string }[] = [];
    let failure: CliError | undefined;
    for (const env of ["qa", "ol"] as const) {
      try {
        return { ...(await download(env)), skipped };
      } catch (error) {
        // 账号问题换环境也没用；其他错误不阻断下一个环境。
        if (!(error instanceof CliError) || error.code === "AUTH_REQUIRED") throw error;
        if (!(error instanceof NotFoundError)) failure ??= error;
        skipped.push({ env, error: error.message });
      }
    }
    // 有环境查询失败时不能说「不存在」，要把失败原因报出来。
    const message = skipped.map(({ error }) => error).join("；");
    throw new CliError(failure?.code ?? "USAGE", message, failure?.hint ?? notFoundHint(since));
  },
});
