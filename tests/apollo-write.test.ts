import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { registry } from "../sites/index.ts";
import { runCli } from "@/core/cli.ts";

const previousHome = process.env.SITECLI_HOME;
const realFetch = globalThis.fetch;
let home: string;

const itemSchema = z.looseObject({ key: z.string(), value: z.string(), comment: z.string() });

interface Entry {
  item: { id: number; key: string; value: string; comment: string; extra?: string };
  isModified: boolean;
  isDeleted: boolean;
}
let entries: Entry[];
let writes: { method: string; path: string; body: unknown }[];
let releaseFails: boolean;

const BASE = "/apps/x/envs/QA/clusters/default/namespaces";

/** 模拟的 Portal，只认识测试用到的接口。 */
async function portal(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  const method = init?.method ?? "GET";
  if (url.hostname.startsWith("cas.")) {
    const location = "http://apollo.qa.internal.hsmob.com/login?ticket=t";
    return new Response(null, { status: 302, headers: { location } });
  }
  if (url.pathname === "/login") {
    return new Response(null, { status: 302, headers: { "set-cookie": "JSESSIONID=s; Path=/" } });
  }
  if (method === "GET") {
    const namespace = { baseInfo: { namespaceName: "n" }, items: entries };
    if (url.pathname === "/user") return Response.json({ userId: "me" });
    return Response.json(url.pathname === BASE ? [namespace] : namespace);
  }
  const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
  writes.push({ method, path: url.pathname + url.search, body });
  if (url.pathname.endsWith("/releases")) {
    if (releaseFails) throw new DOMException("超时", "TimeoutError");
    return Response.json({ id: 0, isAbandoned: false, workOrderId: "1" });
  }
  if (method === "DELETE") entries = entries.filter(({ item }) => item.id !== 7);
  else {
    const item = { id: 8, ...itemSchema.parse(body) };
    entries = [
      ...entries.filter((entry) => entry.item.key !== item.key),
      { item, isModified: true, isDeleted: false },
    ];
  }
  return new Response("");
}

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "sitecli-"));
  process.env.SITECLI_HOME = home;
  await writeFile(join(home, "config.toml"), '[sites.apollo]\nauth = "a"\n');
  globalThis.fetch = Object.assign(portal, { preconnect: realFetch.preconnect });
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  if (previousHome === undefined) delete process.env.SITECLI_HOME;
  else process.env.SITECLI_HOME = previousHome;
  await rm(home, { recursive: true });
});

beforeEach(() => {
  const item = { id: 7, key: "k", value: "1", comment: "c", extra: "保留" };
  entries = [{ item, isModified: true, isDeleted: false }];
  writes = [];
  releaseFails = false;
});

async function run(...argv: string[]) {
  let text = "";
  const write = (chunk: string) => {
    text += chunk;
  };
  const target = ["--app", "x", "--namespace", "n"];
  const code = await runCli(["apollo", ...argv, ...target], registry, { out: write, err: write });
  return { code, json: JSON.parse(text) };
}

test.each([
  [["config", "set", "--key", "k", "--value", "2"]],
  [["config", "delete", "--key", "k"]],
  [["release", "create"]],
])("不加 --yes 不发写请求: %j", async (argv) => {
  expect((await run(...argv)).json).toMatchObject({ dryRun: true, executed: false });
  expect(writes).toEqual([]);
});

test("修改时保留原有字段", async () => {
  const { json } = await run("config", "set", "--key", "k", "--value", "2", "--yes");
  expect(json.result).toEqual({ verified: true, unpublished: true });
  const body = { id: 7, key: "k", value: "2", comment: "c", extra: "保留" };
  expect(writes).toEqual([{ method: "PUT", path: `${BASE}/n/item`, body }]);
});

test("新增和删除", async () => {
  await run("config", "set", "--key", "new", "--value", "", "--yes");
  await run("config", "delete", "--key", "k", "--yes");
  expect(writes).toEqual([
    {
      method: "POST",
      path: `${BASE}/n/item`,
      body: { key: "new", value: "", comment: "", lineNum: 0 },
    },
    { method: "DELETE", path: `${BASE}/n/items/7`, body: undefined },
  ]);
});

test("发布返回工单号", async () => {
  const { json } = await run("release", "create", "--yes");
  expect(json.result).toEqual({ workOrderId: "1", status: "submitted", unpublishedLeft: 1 });
});

test("发布超时只提交一次，并提示不要重试", async () => {
  releaseFails = true;
  const { code, json } = await run("release", "create", "--yes");
  expect(code).toBe(6);
  expect(json.error.hint).toContain("不要直接重试");
  expect(writes).toHaveLength(1);
});
