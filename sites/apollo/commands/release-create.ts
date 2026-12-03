import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import {
  assertNamespace,
  createRelease,
  fetchConfig,
  fetchUserId,
  portalLink,
  targetArgs,
} from "../client.ts";

/** 形如 20261203140506-release，和页面的默认标题一致。 */
const defaultTitle = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return `${local.toISOString().slice(0, 19).replace(/\D/g, "")}-release`;
};

export default defineCommand({
  description: "提交一个命名空间的发布审批",
  notes: `说明:
  会发布该命名空间全部未发布的修改，包括别人的。先预览，看 plan.changes 和 plan.byOthers。
  发布走审批：成功只说明工单已提交，审批通过后才生效，此前读到的仍是未发布。
  平台没有可用的审批状态接口，命令无法识别已有待审批的工单。不要重复提交，否则会多出工单。`,
  access: "write",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().min(1).describe("要发布的命名空间"),
    title: z.string().min(1).optional().describe("发布标题，默认「时间-release」"),
    comment: z.string().default("").describe("发布说明"),
  }),
  async plan({ args }) {
    const { env, namespace, comment } = args;
    const fetchPending = async () => {
      const { namespaces, items } = await fetchConfig(env, args);
      assertNamespace(namespace, namespaces);
      return items.filter(
        (item) => item.namespace === namespace && (item.unpublished || item.deleted),
      );
    };
    const pending = await fetchPending();
    const user = await fetchUserId(env);
    const title = args.title ?? defaultTitle();
    const plan = {
      link: portalLink(env, args),
      env,
      app: args.app,
      cluster: args.cluster,
      namespace,
      title,
      comment,
      user,
      byOthers: pending.filter(({ modifiedBy }) => modifiedBy !== user).length,
      changes: pending.map(({ key, value, deleted, modifiedBy, modifiedAt }) => ({
        key,
        action: deleted ? "delete" : "set",
        value,
        modifiedBy,
        modifiedAt,
      })),
    };
    if (pending.length === 0) return { plan };
    return {
      plan,
      async execute() {
        const { workOrderId } = await createRelease(env, args, namespace, { title, comment });
        // 工单已提交，读回失败也要返回工单号，否则使用者会重复提交。
        const left = await fetchPending().catch(() => null);
        return {
          workOrderId: workOrderId ?? null,
          status: left?.length === 0 ? "published" : "submitted",
          unpublishedLeft: left?.length ?? null,
        };
      },
    };
  },
});
