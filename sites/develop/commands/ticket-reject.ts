import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { planAction, ticketIdArg } from "../tickets.ts";

export default defineCommand({
  description: "驳回工单的当前审批节点",
  notes: `说明:
  以当前登录账号的名义驳回，申请人会看到原因。用户对这一张明确同意后才加 --yes。`,
  access: "write",
  positional: ["id"],
  args: z.object({ id: ticketIdArg, reason: z.string().min(1).describe("驳回原因") }),
  plan: ({ args }) => planAction("reject", args.id, args.reason),
});
