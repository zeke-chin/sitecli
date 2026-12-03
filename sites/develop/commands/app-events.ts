import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { formatTime } from "@/core/time.ts";
import { ENV_IDS, post, resolveTarget, targetArgs } from "../client.ts";
import { CONTAINER } from "../container.ts";
import { parseRange, rangeArgs } from "../range.ts";

const eventsSchema = z.object({
  errCode: z.number(),
  total: z.number(),
  data: z.array(
    z.object({
      time: z.number(),
      kind: z.string(),
      type: z.string(),
      reason: z.string(),
      name: z.string(),
      message: z.string().nullish(),
    }),
  ),
});

export default defineCommand({
  description: "查看应用的 k8s 事件，从新到旧：调度、拉镜像、探针失败、重启、扩缩容",
  access: "read",
  args: z.object({
    ...targetArgs,
    type: z.enum(["Normal", "Warning"]).optional().describe("事件类型，排查故障先看 Warning"),
    kind: z.string().optional().describe("对象类型，如 Pod"),
    ...rangeArgs("1h"),
    limit: z.number().int().min(1).max(200).default(50).describe("最多返回条数，看更早的用 --end"),
  }),
  async run({ args }) {
    const { begin, end } = parseRange(args);
    const { cluster } = await resolveTarget(args);
    const { total, data } = await post(`${CONTAINER}/k8s/event/getList`, eventsSchema, {
      appId: args.app,
      env: ENV_IDS[args.env],
      clusterName: cluster,
      startTime: begin,
      endTime: end,
      type: args.type,
      kind: args.kind,
      page: 1,
      pageSize: args.limit,
    });
    const events = data.map(({ time, name, ...event }) => ({
      time: formatTime(time),
      ...event,
      // 事件名是「对象名.随机串」。
      object: name.replace(/\.[0-9a-f]+$/, ""),
    }));
    return {
      cluster,
      start: formatTime(begin),
      end: formatTime(end),
      total,
      returned: events.length,
      hasMore: total > events.length,
      events,
    };
  },
});
