import { z } from "zod";
import { CliError } from "@/core/errors.ts";
import { parseDuration, parseTime } from "@/core/time.ts";

/** 按时间查询的命令共用的参数。 */
export const rangeArgs = (since: string) => ({
  since: z.string().default(since).describe("最近多久，如 30m、2h、7d；填了 --start 则忽略"),
  start: z.string().optional().describe("开始时间"),
  end: z.string().optional().describe("结束时间，默认现在"),
});

export function parseRange(args: { since: string; start?: string; end?: string }) {
  const end = args.end ? parseTime(args.end) : Date.now();
  const begin = args.start ? parseTime(args.start) : end - parseDuration(args.since);
  if (begin >= end) throw new CliError("USAGE", "开始时间必须早于结束时间");
  return { begin, end };
}
