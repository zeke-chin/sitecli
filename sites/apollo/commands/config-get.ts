import { chmod, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { assertNamespace, fetchConfig, portalLink, targetArgs } from "../client.ts";
import { groupByNamespace } from "../group.ts";

export default defineCommand({
  description: "查看应用配置，按命名空间分组；unpublished 为 true 时 value 是未发布的草稿",
  notes: `说明:
  值是完整的原始值，不打码、不截断，可能含密码和密钥。
  不确定有多大时先用 namespace list。对比或批量处理时用 --output，内容和不加时的输出相同。`,
  access: "read",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().optional().describe("命名空间，默认全部"),
    key: z
      .string()
      .optional()
      .describe("只看 key 包含该文本的配置，不区分大小写；没有匹配的命名空间不返回"),
    output: z.string().optional().describe("写入 JSON 文件（仅自己可读），只返回路径和统计"),
  }),
  async run({ args }) {
    const { namespaces: available, items } = await fetchConfig(args.env, args);
    if (args.namespace) assertNamespace(args.namespace, available);
    const keyword = args.key?.toLowerCase();
    const matched = items.filter(({ key }) => !keyword || key.toLowerCase().includes(keyword));
    const namespaces = groupByNamespace(
      args.namespace ? [args.namespace] : available,
      matched,
      keyword !== undefined,
    );
    const groups = Object.entries(namespaces);
    const total = groups.reduce((sum, [, group]) => sum + group.length, 0);
    const result = { link: portalLink(args.env, args), total, namespaces };
    if (!args.output) return result;

    const path = resolve(args.output);
    await writeFile(path, `${JSON.stringify(result)}\n`, { mode: 0o600 });
    // 文件已存在时 mode 不生效。
    await chmod(path, 0o600);
    const counts = Object.fromEntries(groups.map(([name, group]) => [name, group.length]));
    return { link: result.link, total, output: path, counts };
  },
});
