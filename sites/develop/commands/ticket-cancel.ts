import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { planAction, ticketIdArg } from "../tickets.ts";

export default defineCommand({
  description: "撤销自己发起的工单",
  notes: `说明:
  只能在审批中、待接受、已接受时撤销。`,
  access: "write",
  positional: ["id"],
  args: z.object({ id: ticketIdArg }),
  plan: ({ args }) => planAction("cancel", args.id),
});
