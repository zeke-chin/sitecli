import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { runCli } from "@/core/cli.ts";
import { SKILL_FILES } from "@/core/skill.ts";

const ROOT = join(import.meta.dir, "../skills/sitecli");

async function run(...argv: string[]) {
  let out = "";
  let err = "";
  const output = {
    out: (text: string) => void (out += text),
    err: (text: string) => void (err += text),
  };
  return { code: await runCli(argv, {}, output), out, err };
}

test("skill 目录下的文件都已嵌入，内容一致", async () => {
  const entries = await readdir(ROOT, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1));
  expect(Object.keys(SKILL_FILES).toSorted()).toEqual(paths.toSorted());
  for (const path of paths) {
    const { code, out } = await run("--skill", "show", path);
    expect(code).toBe(0);
    expect(out).toBe(await Bun.file(join(ROOT, path)).text());
  }
});

test("--skill 输出 SKILL.md，并说明怎么读 references", async () => {
  const { code, out, err } = await run("--skill");
  expect({ code, err }).toEqual({ code: 0, err: "" });
  expect(out).toStartWith("---\nname: sitecli\n");
  expect(out).toContain("sitecli --skill show references/");
});

test.each([[["export"]], [["export", "sitecli"]]])("--skill %j 导出完整目录", async (args) => {
  const { code, out } = await run("--skill", ...args);
  expect(code).toBe(0);
  const files = await new Bun.Archive(new TextEncoder().encode(out)).files();
  const actual: Record<string, string> = {};
  for (const [path, file] of files) actual[path.replace(/^sitecli\//, "")] = await file.text();
  expect(actual).toEqual(SKILL_FILES);
});

test.each([
  [["show"]],
  [["show", "references/nope.md"]],
  [["show", "toString"]],
  [["export", "other"]],
  [["export", "sitecli", "extra"]],
  [["list"]],
])("--skill 用法错误: %j", async (args) => {
  const { code, out, err } = await run("--skill", ...args);
  expect({ code, out }).toEqual({ code: 2, out: "" });
  expect(JSON.parse(err).error.code).toBe("USAGE");
});

test("顶层帮助说明怎么读和安装 skill", async () => {
  for (const argv of [[], ["--help"]]) {
    const { out } = await run(...argv);
    expect(out).toContain("上下文里已有 sitecli skill 则跳过");
    expect(out).toMatch(/^ {2}sitecli --skill {2,}\S/m);
    expect(out).toContain("sitecli --skill export");
    expect(out).toMatch(/^ {2}--skill {2,}\S/m);
    expect(out).toContain("sitecli --skill show references/<网站>.md");
  }
  expect((await run("list", "--help")).out).not.toContain("--skill");
  const { code, err } = await run("list", "--skill");
  expect(code).toBe(2);
  expect(err).not.toContain("Did you mean");
});
