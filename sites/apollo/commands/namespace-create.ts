import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { CliError } from "@/core/errors.ts";
import { createNamespace, fetchConfig, portalLink, targetArgs } from "../client.ts";

export default defineCommand({
  description: "新建私有命名空间（properties 格式）",
  notes: `说明:
  会出现在该环境的全部集群，--cluster 只用来检查是否已存在和读回核对。
  QA 和线上互相独立，要分别创建。命名空间本身不需要发布。`,
  access: "write",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().min(1).describe("新命名空间的名字"),
    comment: z.string().default("").describe("备注"),
  }),
  async plan({ args }) {
    const { env, app, namespace, comment } = args;
    const { namespaces } = await fetchConfig(env, args);
    const exists = namespaces.includes(namespace);
    const plan = {
      link: portalLink(env, args),
      env,
      app,
      namespace,
      comment,
      action: exists ? "none" : "create",
      existing: namespaces,
    };
    if (exists) return { plan };
    return {
      plan,
      async execute() {
        await createNamespace(env, app, namespace, comment);
        const after = await fetchConfig(env, args);
        if (!after.namespaces.includes(namespace)) {
          throw new CliError("UPSTREAM", `创建后没有读到命名空间 ${namespace}`);
        }
        return { verified: true };
      },
    };
  },
});
