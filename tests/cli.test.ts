import { expect, test } from "bun:test";
import { z } from "zod";
import { registry as realRegistry } from "../sites/index.ts";
import { RESERVED_NAMES, runCli } from "@/core/cli.ts";
import { defineCommand, defineSite, type Registry } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";

const registry: Registry = {
  demo: {
    description: "测试网站",
    load: async () =>
      defineSite({
        commands: {
          search: defineCommand({
            description: "搜索",
            access: "read",
            args: z.object({
              query: z.string().describe("关键词"),
              pageSize: z.number().int().default(50),
              env: z.enum(["qa", "ol"]).default("qa"),
              raw: z.boolean().default(false),
            }),
            run: async ({ args }) => args,
          }),
          remove: defineCommand({
            description: "删除",
            access: "write",
            args: z.object({ id: z.string() }),
            run: async ({ args }) => ({ removed: args.id }),
          }),
          expired: defineCommand({
            description: "登录失效",
            access: "read",
            args: z.object({}),
            run: async () => {
              throw new CliError("AUTH_REQUIRED", "登录已失效", "请重新登录");
            },
          }),
        },
      }),
  },
  broken: {
    description: "加载失败的网站",
    load: async () => {
      throw new Error("加载失败");
    },
  },
};

async function run(...argv: string[]) {
  let out = "";
  const code = await runCli(argv, registry, (text) => {
    out += text;
  });
  return { code, out };
}

async function runJson(...argv: string[]) {
  const { code, out } = await run(...argv);
  return { code, json: JSON.parse(out) };
}

test("解析参数并填充默认值", async () => {
  expect(await runJson("demo", "search", "--query", "error", "--page-size", "5", "--raw")).toEqual({
    code: 0,
    json: { ok: true, data: { query: "error", pageSize: 5, env: "qa", raw: true } },
  });
});

test.each([
  [["demo", "search"]],
  [["demo", "search", "--query", "x", "--page-size", "abc"]],
  [["demo", "search", "--query", "x", "--env", "prod"]],
  [["demo", "search", "--nope"]],
  [["demo", "nope"]],
  [["demo"]],
  [["nope"]],
  [[]],
])("用法错误返回 USAGE: %j", async (argv) => {
  const { code, json } = await runJson(...argv);
  expect(code).toBe(2);
  expect(json.error.code).toBe("USAGE");
});

test("写操作默认只预览，--yes 才执行", async () => {
  expect((await runJson("demo", "remove", "--id", "1")).json).toEqual({
    ok: true,
    dryRun: true,
    data: { command: "demo remove", args: { id: "1" } },
  });
  expect((await runJson("demo", "remove", "--id", "1", "--yes")).json.data).toEqual({
    removed: "1",
  });
});

test("业务错误映射到对应退出码", async () => {
  expect(await runJson("demo", "expired")).toEqual({
    code: 3,
    json: {
      ok: false,
      error: { code: "AUTH_REQUIRED", message: "登录已失效", hint: "请重新登录" },
    },
  });
});

test("一个网站加载失败不影响其他网站", async () => {
  expect((await runJson("broken", "x")).code).toBe(1);
  expect((await runJson("demo", "search", "--query", "x")).code).toBe(0);
  expect((await runJson("list")).json.data).toHaveLength(2);
});

test("帮助信息包含从 zod 生成的选项", async () => {
  const { code, out } = await run("demo", "search", "--help");
  expect(code).toBe(0);
  expect(out).toContain("--page-size <number>");
  expect(out).toContain("关键词；必填");
});

test("网站名不与框架命令冲突", () => {
  expect(Object.keys(realRegistry).filter((name) => RESERVED_NAMES.includes(name))).toEqual([]);
});
