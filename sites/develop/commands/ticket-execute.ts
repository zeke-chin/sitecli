import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { planAction, ticketIdArg } from "../tickets.ts";

export default defineCommand({
  description: "执行审批已通过的工单（发起人执行节点），会真正触发变更",
  notes: `说明:
  只用于自己发起、当前节点 needsExecute 为 true 的工单。执行后平台会自动做变更，如发布线上。`,
  access: "write",
  positional: ["id"],
  args: z.object({ id: ticketIdArg }),
  plan: ({ args }) => planAction("execute", args.id),
});
