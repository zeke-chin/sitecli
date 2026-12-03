import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { fetchTicket, ticketIdArg, toDetail } from "../tickets.ts";

export default defineCommand({
  description: "查看工单的申请内容、处理结果和审批流程，current 为 true 的是当前节点",
  access: "read",
  positional: ["id"],
  args: z.object({ id: ticketIdArg }),
  run: async ({ args }) => toDetail(args.id, await fetchTicket(args.id)),
});
