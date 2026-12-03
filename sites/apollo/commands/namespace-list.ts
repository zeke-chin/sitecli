import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { fetchConfig, portalLink, targetArgs } from "../client.ts";

export default defineCommand({
  description: "列出命名空间和大小，不含配置值；用来决定 config get 怎么取",
  access: "read",
  args: z.object({ ...targetArgs, env: envArg }),
  async run({ args }) {
    const { namespaces, items } = await fetchConfig(args.env, args);
    return {
      link: portalLink(args.env, args),
      total: namespaces.length,
      namespaces: namespaces.map((name) => {
        const own = items.filter(({ namespace }) => namespace === name);
        return {
          name,
          items: own.length,
          valueChars: own.reduce((sum, { value }) => sum + value.length, 0),
          unpublished: own.filter(({ unpublished, deleted }) => unpublished || deleted).length,
        };
      }),
    };
  },
});
