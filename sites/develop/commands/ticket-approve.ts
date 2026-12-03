import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { planAction, ticketIdArg } from "../tickets.ts";

export default defineCommand({
  description: "同意工单的当前审批节点",
  notes: `说明:
  以当前登录账号的名义审批。先预览，把 plan.ticket 给用户看，用户对这一张明确同意后才加 --yes。
  当前节点是「发起人执行」时会报错，那是真正执行变更，用 ticket execute。`,
  access: "write",
  positional: ["id"],
  args: z.object({ id: ticketIdArg }),
  plan: ({ args }) => planAction("approve", args.id),
});
