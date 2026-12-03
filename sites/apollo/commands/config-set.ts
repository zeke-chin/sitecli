import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { CliError } from "@/core/errors.ts";
import {
  createItem,
  fetchRawItem,
  findItem,
  portalLink,
  targetArgs,
  updateItem,
} from "../client.ts";

export default defineCommand({
  description: "新增或修改一个配置项的草稿，不会发布",
  notes: `说明:
  key 不存在则新增，已存在则修改。只写草稿，要用 release create 提交发布后才生效。
  写完会读回核对，不一致时报错。`,
  access: "write",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().min(1).describe("命名空间，用 config get 查看有哪些"),
    key: z.string().min(1).describe("配置项的 key，完整匹配"),
    value: z.string().describe("新的值，可以是空字符串"),
    comment: z.string().optional().describe("备注；修改时不填则保留原备注"),
  }),
  async plan({ args }) {
    const { env, app, cluster, namespace, key, value } = args;
    const old = await findItem(env, args, namespace, key);
    const comment = args.comment ?? old?.comment ?? "";
    const unchanged = old?.value === value && old.comment === comment;
    const action = old ? "update" : "create";
    const plan = {
      link: portalLink(env, args),
      env,
      app,
      cluster,
      namespace,
      key,
      action: unchanged ? "none" : action,
      old: old ?? null,
      new: { value, comment },
    };
    if (unchanged) return { plan };
    return {
      plan,
      async execute() {
        if (old) {
          const raw = await fetchRawItem(env, args, old);
          await updateItem(env, args, namespace, { ...raw, value, comment });
        } else {
          await createItem(env, args, namespace, { key, value, comment });
        }
        const saved = await findItem(env, args, namespace, key);
        if (saved?.value !== value) {
          throw new CliError("UPSTREAM", `写入后读回的 ${key} 与预期不一致`);
        }
        return { verified: true, unpublished: saved.unpublished };
      },
    };
  },
});
