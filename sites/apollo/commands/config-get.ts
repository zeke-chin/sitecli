import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { assertNamespace, fetchConfig, portalLink, targetArgs } from "../client.ts";

export default defineCommand({
  description: "查看应用配置，返回完整原始值；unpublished 为 true 时 value 是未发布的草稿",
  notes: `说明:
  不打码、不截断，结果可能含密码和密钥。要对比或批量处理时重定向到文件，用脚本在本地处理。`,
  access: "read",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().optional().describe("命名空间，默认全部"),
    key: z.string().optional().describe("只看 key 包含该文本的配置，不区分大小写"),
  }),
  async run({ args }) {
    const { namespaces, items } = await fetchConfig(args.env, args);
    if (args.namespace) assertNamespace(args.namespace, namespaces);
    const keyword = args.key?.toLowerCase() ?? "";
    const matched = items.filter(
      ({ namespace, key }) =>
        (!args.namespace || namespace === args.namespace) && key.toLowerCase().includes(keyword),
    );
    return { link: portalLink(args.env, args), namespaces, total: matched.length, items: matched };
  },
});
