import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";
import { pageArgs, pageInfo } from "@/core/paging.ts";
import { parseDuration } from "@/core/time.ts";
import { fetchTickets, TICKET_STATUS, toTicket } from "../tickets.ts";

const TABS = { issued: 0, todo: 1, done: 2 } as const;

export default defineCommand({
  description: "查看工单：待我审批、我审批过的、我发起的，从新到旧",
  access: "read",
  args: z.object({
    tab: z
      .enum(["todo", "done", "issued"])
      .default("todo")
      .describe("todo 待我处理，done 我处理过，issued 我发起的"),
    status: z
      .enum([
        "confirmed",
        "approving",
        "canceled",
        "rejected",
        "to-accept",
        "accepted",
        "processing",
        "failed",
        "done",
      ])
      .optional()
      .describe("只看某种状态，todo 不支持"),
    since: z.string().optional().describe("最近多久，如 7d，todo 不支持；默认全部"),
    ...pageArgs(),
  }),
  async run({ args }) {
    if (args.tab === "todo" && (args.status || args.since)) {
      throw new CliError("USAGE", "--tab todo 不支持 --status 和 --since");
    }
    const now = Date.now();
    const request = fetchTickets({
      type: TABS[args.tab],
      current: args.page,
      size: args.limit,
      status: args.status && [TICKET_STATUS[args.status].code],
      ...(args.since ? { startDate: now - parseDuration(args.since), endDate: now } : {}),
    });
    const { count, results } = await request.catch((error: unknown) => {
      // 翻过最后一页时平台报「服务器开小差了」，和真正的故障分不开。
      if (args.page === 1 || !(error instanceof CliError) || error.code !== "UPSTREAM") throw error;
      throw new CliError("UPSTREAM", error.message, "可能翻过了最后一页，减小 --page 再试");
    });
    const tickets = results.map(toTicket);
    return { ...pageInfo(args, count, tickets.length), tickets };
  },
});
