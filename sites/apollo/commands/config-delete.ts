import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { CliError } from "@/core/errors.ts";
import { deleteItem, fetchRawItem, findItem, portalLink, targetArgs } from "../client.ts";

export default defineCommand({
  description: "删除一个配置项的草稿，不会发布",
  notes: `说明:
  只写草稿，要用 release create 提交发布后才生效。plan.old 是删除前的值，需要恢复时用它重新 set。`,
  access: "write",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().min(1).describe("命名空间，用 config get 查看有哪些"),
    key: z.string().min(1).describe("配置项的 key，完整匹配"),
  }),
  async plan({ args }) {
    const { env, app, cluster, namespace, key } = args;
    const old = await findItem(env, args, namespace, key);
    if (!old) {
      throw new CliError("USAGE", `${namespace} 里没有 ${key}，或已删除`, "用 config get 核对");
    }
    const link = portalLink(env, args);
    return {
      plan: { link, env, app, cluster, namespace, key, action: "delete", old },
      async execute() {
        const { id } = await fetchRawItem(env, args, old);
        await deleteItem(env, args, namespace, id);
        if (await findItem(env, args, namespace, key)) {
          throw new CliError("UPSTREAM", `删除后仍能读到 ${key}`);
        }
        return { verified: true };
      },
    };
  },
});
