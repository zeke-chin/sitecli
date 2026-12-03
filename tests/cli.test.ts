import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { registry as realRegistry } from "../sites/index.ts";
import { RESERVED_NAMES, runCli } from "@/core/cli.ts";
import { defineCommand, defineSite, type Registry } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";

const previousHome = process.env.SITECLI_HOME;
let home: string;
const CONFIG = "[sites.demo]\n[sites.broken]\n[sites.off]\nenabled = false\n";

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "sitecli-"));
  process.env.SITECLI_HOME = home;
  await writeFile(join(home, "config.toml"), CONFIG);
});

afterAll(async () => {
  if (previousHome === undefined) delete process.env.SITECLI_HOME;
  else process.env.SITECLI_HOME = previousHome;
  await rm(home, { recursive: true });
});

const removed: string[] = [];

const item = {
  description: "条目",
  commands: {
    search: defineCommand({
      description: "搜索",
      access: "read",
      positional: ["query"],
      args: z.object({
        query: z.string().describe("关键词"),
        pageSize: z.number().int().default(50).describe("每页条数"),
        env: z.enum(["qa", "ol"]).default("qa"),
        raw: z.boolean().default(false),
        tag: z.array(z.string()).default([]),
      }),
      run: async ({ args }) => args,
    }),
    dump: defineCommand({
      description: "大结果",
      access: "read",
      args: z.object({ size: z.number(), output: z.string().optional() }),
      run: async ({ args }) => "x".repeat(args.size),
    }),
    download: defineCommand({
      description: "已写文件",
      access: "read",
      allowLarge: true,
      args: z.object({}),
      run: async () => "x".repeat(60_000),
    }),
    remove: defineCommand({
      description: "删除",
      access: "write",
      args: z.object({ id: z.string() }),
      plan: async ({ args }) => ({
        plan: { remove: args.id },
        execute:
          args.id === "none"
            ? undefined
            : async () => {
                if (args.id === "timeout") throw new CliError("UPSTREAM", "请求超时");
                if (args.id === "denied") throw new CliError("USAGE", "没有权限", "找管理员");
                removed.push(args.id);
                return { removed: args.id };
              },
      }),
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
};

const registry: Registry = {
  demo: { description: "测试网站", load: async () => defineSite({ groups: { item } }) },
  off: { description: "已关闭", load: async () => defineSite({ groups: { item } }) },
  undeclared: { description: "没有声明", load: async () => defineSite({ groups: { item } }) },
  broken: {
    description: "加载失败的网站",
    load: async () => {
      throw new Error("加载失败");
    },
  },
};

async function run(...argv: string[]) {
  let out = "";
  let err = "";
  const code = await runCli(argv, registry, {
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
  });
  return { code, out, err };
}

test("解析位置参数、选项和可重复选项，stdout 只有数据", async () => {
  const argv = ["search", "error", "--page-size", "5", "--raw", "--tag", "a", "--tag", "b"];
  const { code, out, err } = await run("demo", "item", ...argv);
  expect({ code, err }).toEqual({ code: 0, err: "" });
  expect(JSON.parse(out)).toEqual({
    query: "error",
    pageSize: 5,
    env: "qa",
    raw: true,
    tag: ["a", "b"],
  });
});

test.each([
  [["demo", "item", "search"]],
  [["demo", "item", "search", "x", "extra"]],
  [["demo", "item", "search", "x", "--page-size", "abc"]],
  [["demo", "item", "search", "x", "--env", "prod"]],
  [["demo", "item", "search", "x", "--nope"]],
  [["demo", "item", "nope"]],
  [["demo", "nope"]],
  [["nope"]],
])("用法错误以 JSON 写 stderr，stdout 为空: %j", async (argv) => {
  const { code, out, err } = await run(...argv);
  expect({ code, out }).toEqual({ code: 2, out: "" });
  expect(JSON.parse(err).error.code).toBe("USAGE");
});

const errorMessage = async (...argv: string[]) =>
  JSON.parse((await run("demo", "item", ...argv)).err).error.message;

test("参数错误用命令行参数名提示", async () => {
  expect(await errorMessage("search")).toBe("缺少 <query>");
  expect(await errorMessage("remove")).toBe("缺少 --id");
  expect(await errorMessage("search", "x", "--page-size", "abc")).toStartWith("--page-size: ");
});

test.each([[[]], [["demo"]], [["demo", "item"]]])("缺少子命令时显示帮助: %j", async (argv) => {
  const { code, out, err } = await run(...argv);
  expect({ code, err }).toEqual({ code: 0, err: "" });
  expect(out).toStartWith(["Usage: sitecli", ...argv].join(" "));
  expect(out).toContain("Commands:");
});

test("写操作默认只预览，--yes 才执行", async () => {
  expect(JSON.parse((await run("demo", "item", "remove", "--id", "1")).out)).toEqual({
    dryRun: true,
    executed: false,
    plan: { remove: "1" },
    hint: "确认无误后加 --yes 执行",
  });
  expect(removed).toEqual([]);
  const { out } = await run("demo", "item", "remove", "--id", "1", "--yes");
  expect(JSON.parse(out)).toEqual({
    dryRun: false,
    executed: true,
    plan: { remove: "1" },
    result: { removed: "1" },
  });
  expect(removed).toEqual(["1"]);
});

test("结果过大时报错，不截断", async () => {
  expect((await run("demo", "item", "dump", "--size", "49000")).code).toBe(0);
  const { code, out, err } = await run("demo", "item", "dump", "--size", "50000");
  expect({ code, out }).toEqual({ code: 2, out: "" });
  expect(JSON.parse(err).error.hint).toBe("缩小查询范围，或加 --output 写入文件");
  expect((await run("demo", "item", "download")).code).toBe(0);
});

test("没有改动时加 --yes 也不执行", async () => {
  const { out } = await run("demo", "item", "remove", "--id", "none", "--yes");
  expect(JSON.parse(out)).toMatchObject({ dryRun: false, executed: false });
});

const removeHint = async (id: string) =>
  JSON.parse((await run("demo", "item", "remove", "--id", id, "--yes")).err).error.hint;

test("写入失败且结果未知时提示不要直接重试，明确被拒绝的不提示", async () => {
  expect(await removeHint("timeout")).toContain("不要直接重试");
  expect(await removeHint("denied")).toBe("找管理员");
});

test("帮助里标明写操作", async () => {
  expect((await run("demo", "item", "remove", "--help")).out).toContain("加 --yes 才执行");
});

test("业务错误映射到对应退出码", async () => {
  const { code, out, err } = await run("demo", "item", "expired");
  expect({ code, out }).toEqual({ code: 3, out: "" });
  expect(JSON.parse(err)).toEqual({
    error: { code: "AUTH_REQUIRED", message: "登录已失效", hint: "请重新登录" },
  });
});

test("一个网站加载失败不影响其他网站", async () => {
  expect((await run("broken", "x")).code).toBe(1);
  expect((await run("demo", "item", "search", "x")).code).toBe(0);
  expect(JSON.parse((await run("list")).out)).toHaveLength(4);
});

test("帮助信息包含从 zod 生成的参数", async () => {
  const { code, out } = await run("demo", "item", "search", "--help");
  expect(code).toBe(0);
  expect(out).toContain("[query]");
  expect(out).toContain("--page-size <number>");
  expect(out).not.toContain("--query");
});

test("网站名不与框架命令冲突", () => {
  expect(Object.keys(realRegistry).filter((name) => RESERVED_NAMES.includes(name))).toEqual([]);
});

test("没有声明或已关闭的站点不能用，也不出现在帮助里", async () => {
  for (const name of ["off", "undeclared"]) {
    const { code, out, err } = await run(name, "item", "search", "x");
    expect({ code, out }).toEqual({ code: 2, out: "" });
    expect(JSON.parse(err).error.message).toBe(`站点 ${name} 没有启用`);
  }
  const help = (await run()).out;
  expect(help).toContain("demo");
  expect(help).not.toContain("undeclared");
  const list: { name: string; enabled: boolean }[] = JSON.parse((await run("list")).out);
  expect(list.filter(({ enabled }) => enabled).map(({ name }) => name)).toEqual(["demo", "broken"]);
});

test("没有配置文件时生成模板，模板声明了全部站点", async () => {
  const empty = join(home, "empty");
  process.env.SITECLI_HOME = empty;
  try {
    expect(JSON.parse((await run("demo")).err).error.code).toBe("AUTH_REQUIRED");
    const template = Bun.TOML.parse(await Bun.file(join(empty, "config.toml")).text());
    expect(template).toHaveProperty("auth.weimob-cas.username", "");
    for (const name of Object.keys(realRegistry)) {
      expect(template).toHaveProperty(["sites", name, "auth"], "weimob-cas");
    }
  } finally {
    process.env.SITECLI_HOME = home;
  }
});

test("notes 显示在帮助末尾", async () => {
  const command = defineCommand({
    description: "下载",
    notes: "特殊处理: 额外生成文件",
    access: "read",
    args: z.object({}),
    run: async () => null,
  });
  const site = defineSite({ groups: { item: { description: "条目", commands: { command } } } });
  let out = "";
  const output = { out: (text: string) => void (out += text), err: () => {} };
  const demo = { demo: { description: "示例", load: async () => site } };
  expect(await runCli(["demo", "item", "command", "--help"], demo, output)).toBe(0);
  expect(out.trimEnd().endsWith("特殊处理: 额外生成文件")).toBe(true);
});
