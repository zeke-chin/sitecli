import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { jwtExpiry, PlatformClient } from "../sites/agent-platform/client.ts";
import { buildLastLlmCall } from "../sites/agent-platform/last-call.ts";
import type { Fetcher } from "@/core/http.ts";
import { parseJsonExact, readJson } from "@/core/json.ts";

const previousHome = process.env.SITECLI_HOME;
let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "sitecli-"));
  process.env.SITECLI_HOME = home;
  const config =
    '[auth.main]\nusername = "u"\npassword = "p"\n[sites.agent-platform]\nauth = "main"\n';
  await writeFile(join(home, "config.toml"), config);
});

afterEach(async () => {
  if (previousHome === undefined) delete process.env.SITECLI_HOME;
  else process.env.SITECLI_HOME = previousHome;
  await rm(home, { recursive: true });
});

const jwt = (exp: number, id: number) =>
  `h.${Buffer.from(JSON.stringify({ exp, id })).toString("base64url")}.s`;

/** 只认最近一次登录发放的 token。 */
function fakeServer({ loginStatus = 200 } = {}) {
  const state = { logins: 0, valid: "" };
  const fetcher: Fetcher = async (url, init) => {
    if (url.endsWith("/v1/auth/login")) {
      state.logins += 1;
      if (loginStatus !== 200) return Response.json({ detail: "x" }, { status: loginStatus });
      state.valid = jwt(Date.now() / 1000 + 3600, state.logins);
      return Response.json({ token: state.valid });
    }
    const authorized = new Headers(init.headers).get("authorization") === `Bearer ${state.valid}`;
    return authorized ? Response.json({ ok: true }) : Response.json({}, { status: 401 });
  };
  return { state, client: new PlatformClient(fetcher) };
}

const get = (client: PlatformClient) =>
  client.get("qa", "t", "/x", {}, z.object({ ok: z.boolean() }));

test("自动登录并复用 token，失效后并发请求只重新登录一次", async () => {
  const { state, client } = fakeServer();
  await get(client);
  await get(client);
  expect(state.logins).toBe(1);

  state.valid = "已失效";
  await Promise.all([get(client), get(client), get(client)]);
  expect(state.logins).toBe(2);
});

test("密码被拒后不再自动重试", async () => {
  const { state, client } = fakeServer({ loginStatus: 401 });
  await expect(get(client)).rejects.toThrow("登录被拒绝");
  await expect(get(client)).rejects.toThrow("避免锁号");
  expect(state.logins).toBe(1);
});

test("读取 JWT 过期时间", () => {
  expect(jwtExpiry(jwt(100, 1))).toBe(100_000);
  expect(jwtExpiry("不是 JWT")).toBeNull();
});

test("长整数不丢精度", () => {
  const text = '{"id":1234567890123456789,"n":1.5}';
  expect(JSON.stringify(parseJsonExact(text))).toBe(text);
});

const llm = (start: number, extra: Record<string, string>) => ({
  span_id: `s${start}`,
  start_time_ms: start,
  attributes: { "gen_ai.span.kind": "LLM", ...extra },
});

test("长整数经过 schema 校验后仍不丢精度", async () => {
  const text = '{"items":[{"id":1234567890123456789,"log_time":1796265132532}]}';
  const schema = z.object({ items: z.array(z.looseObject({ log_time: z.number() })) });
  expect(JSON.stringify(schema.parse(await readJson(new Response(text))))).toContain(
    '"id":1234567890123456789',
  );
  expect(await readJson(new Response("<html>"))).toBeUndefined();
});

test("取全部 trace 中最后一次 LLM 调用", () => {
  const messages = '[{"role":"user"}]';
  const result = buildLastLlmCall([
    {
      traceId: "b",
      spans: [
        llm(3, { "gen_ai.input.messages": messages, "error.code": "E1", "error.message": "m" }),
      ],
    },
    { traceId: "a", spans: [llm(1, {}), { start_time_ms: 9, attributes: {} }] },
  ]);
  expect(result).toMatchObject({
    trace_id: "b",
    span_id: "s3",
    error: { code: "E1", message: "m" },
    input_messages: [{ role: "user" }],
    output_messages: null,
  });
  expect(result?.calls.map((call) => call.span_id)).toEqual(["s1", "s3"]);
  expect(result?.warnings).toHaveLength(2);
  expect(buildLastLlmCall([{ traceId: "a", spans: [] }])).toBeNull();
});
