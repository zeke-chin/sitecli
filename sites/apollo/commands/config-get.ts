import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { assertNamespace, displayArgs, fetchConfig, portalLink, targetArgs } from "../client.ts";
import { display } from "../config.ts";

export default defineCommand({
  description: "查看应用配置；unpublished 为 true 时 value 是未发布的草稿",
  access: "read",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().optional().describe("命名空间，默认全部"),
    key: z.string().optional().describe("只看 key 包含该文本的配置，不区分大小写"),
    limit: z.number().int().min(1).default(200).describe("最多返回条数"),
    ...displayArgs,
  }),
  async run({ args }) {
    const { namespaces, items } = await fetchConfig(args.env, args);
    if (args.namespace) assertNamespace(args.namespace, namespaces);
    const keyword = args.key?.toLowerCase() ?? "";
    const matched = items.filter(
      ({ namespace, key }) =>
        (!args.namespace || namespace === args.namespace) && key.toLowerCase().includes(keyword),
    );
    const returned = matched.slice(0, args.limit);
    return {
      link: portalLink(args.env, args),
      namespaces,
      total: matched.length,
      returned: returned.length,
      hasMore: matched.length > returned.length,
      items: returned.map((item) => ({ ...item, value: display(item.key, item.value, args) })),
    };
  },
});
