import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { planAction, ticketIdArg } from "../tickets.ts";

export default defineCommand({
  description: "催办自己发起的工单，会通知审批人",
  notes: `说明:
  只能在审批中、待接受、已接受时催办。每执行一次就通知一次，不要重复执行。`,
  access: "write",
  positional: ["id"],
  args: z.object({ id: ticketIdArg }),
  plan: ({ args }) => planAction("remind", args.id),
});
