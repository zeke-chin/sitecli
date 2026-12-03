import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";
import { formatTime, parseDuration, parseTime } from "@/core/time.ts";
import { post, resolveTarget, targetArgs } from "../client.ts";
import { collect, type Hit, toFilters } from "../log-query.ts";

const PORTAL = "/galaxy/apiService/logcenter/portal";
const MAX_TEXT = 2000;
const SUMMARY_FIELDS = [
  "level",
  "message",
  "trace_id",
  "logger_name",
  "k8s_pod_name",
  "exception_name",
  "exception_message",
];

// 查询失败时平台也可能返回 code 0 加 data null，这里不允许 null，避免误当成没有日志。
const searchSchema = z.object({
  timed_out: z.boolean(),
  hits: z.object({
    total: z.object({ value: z.number() }),
    hits: z.array(z.object({ _id: z.string(), _source: z.looseObject({ log_time: z.number() }) })),
  }),
});

function format({ _source: { log_time, ...source } }: Hit, full: boolean) {
  const time = formatTime(log_time);
  if (full) return { time, ...source };
  const entries = SUMMARY_FIELDS.filter((name) => source[name] != null && source[name] !== "").map(
    (name) => {
      const value = source[name];
      const long = typeof value === "string" && value.length > MAX_TEXT;
      return [name, long ? `${value.slice(0, MAX_TEXT)}…(共 ${value.length} 字符)` : value];
    },
  );
  return { time, ...Object.fromEntries(entries) };
}

export default defineCommand({
  description: "查询应用日志",
  access: "read",
  args: z.object({
    ...targetArgs,
    query: z.string().optional().describe("关键词，按完整短语匹配所有字段"),
    lucene: z.string().optional().describe("Lucene 语法，如 level:ERROR AND message:timeout"),
    level: z.string().optional().describe("日志级别，如 ERROR"),
    traceId: z.string().optional().describe("链路 ID"),
    pod: z.string().optional().describe("Pod 名"),
    filter: z.array(z.string()).default([]).describe("字段=值 或 字段!=值"),
    since: z.string().default("30m").describe("最近多久，如 30m、2h、7d；填了 --start 则忽略"),
    start: z.string().optional().describe("开始时间"),
    end: z.string().optional().describe("结束时间，默认现在"),
    order: z.enum(["desc", "asc"]).default("desc").describe("时间排序"),
    limit: z.number().int().min(1).max(10000).default(50).describe("最多返回条数"),
    full: z.boolean().default(false).describe("返回全部字段且不截断"),
    output: z.string().optional().describe("把日志写入 JSONL 文件，只返回路径和统计"),
  }),
  async run({ args }) {
    const end = args.end ? parseTime(args.end) : Date.now();
    const begin = args.start ? parseTime(args.start) : end - parseDuration(args.since);
    if (begin >= end) throw new CliError("USAGE", "开始时间必须早于结束时间");

    const filterList = toFilters([
      ...args.filter,
      ...(args.level ? [`level=${args.level}`] : []),
      ...(args.traceId ? [`trace_id=${args.traceId}`] : []),
      ...(args.pod ? [`k8s_pod_name=${args.pod}`] : []),
    ]);
    const filter = [
      ...(args.query
        ? [{ multi_match: { type: "phrase", query: args.query, lenient: true } }]
        : []),
      ...(args.lucene ? [{ query_string: { query: args.lucene } }] : []),
    ];

    const { cluster, headers } = await resolveTarget(args);
    const [{ total, hits }, sampling] = await Promise.all([
      collect({ begin, end, order: args.order, limit: args.limit }, async (beginTime, endTime) => {
        const result = await post(
          `${PORTAL}/search`,
          searchSchema,
          {
            appid: args.app,
            beginTime,
            endTime,
            content: { must: [], filter, should: [], must_not: [] },
            filterList,
            // 只影响直方图，CLI 不用，取粗粒度减少计算。
            interval: "1d",
            order: args.order,
          },
          headers,
        );
        if (result.timed_out) {
          throw new CliError("UPSTREAM", "日志查询超时，结果不完整", "缩小时间范围后重试");
        }
        return { total: result.hits.total.value, hits: result.hits.hits };
      }),
      post(
        `${PORTAL}/protectRecord`,
        z.object({ notice: z.string().nullish(), list: z.array(z.unknown()).nullish() }).nullable(),
        { appid: args.app },
        headers,
      ),
    ]);

    const logs = hits.map((hit) => format(hit, args.full));
    const summary = {
      cluster,
      start: formatTime(begin),
      end: formatTime(end),
      total,
      returned: logs.length,
      hasMore: total > logs.length,
      samplingNotice: sampling?.notice ?? null,
      samplingRecords: sampling?.list?.length ?? 0,
    };
    if (!args.output) return { ...summary, logs };

    const path = resolve(args.output);
    await writeFile(path, logs.map((log) => `${JSON.stringify(log)}\n`).join(""), { mode: 0o600 });
    return { ...summary, output: path };
  },
});
