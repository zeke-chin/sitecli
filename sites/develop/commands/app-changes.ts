import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { pageArgs, pageInfo } from "@/core/paging.ts";
import { formatTime } from "@/core/time.ts";
import { toChange, changeSchema } from "../changes.ts";
import { assertApp } from "../cicd.ts";
import { post } from "../client.ts";
import { parseRange, rangeArgs } from "../range.ts";

export default defineCommand({
  description: "查看谁在什么时候改了应用：发布、重启、环境变量、探针、域名、扩缩容等，从新到旧",
  access: "read",
  notes: `说明:
  所有环境的变更在一起，用返回的 env 区分。
  发布类的 deployId 对应 deploy history；走审批的线上发布没有镜像和分支，要用它去查。
  --full 的 detail 是平台原始数据，可能含环境变量里的密码。`,
  args: z.object({
    app: z.string().min(1).describe("应用 ID，用 app search 查找"),
    ...rangeArgs("7d"),
    full: z.boolean().default(false).describe("附带每条变更的原始明细 detail"),
    ...pageArgs(),
  }),
  async run({ args }) {
    const { begin, end } = parseRange(args);
    const { total, list } = await post(
      "/change-center/default/modify/data/search",
      z.object({ total: z.number(), list: z.array(changeSchema) }),
      {
        auditResourceId: args.app,
        startTime: begin,
        endTime: end,
        page: args.page,
        pageSize: args.limit,
      },
    );
    if (total === 0) await assertApp(args.app);
    const changes = list.map((item) => toChange(item, args.full));
    return {
      start: formatTime(begin),
      end: formatTime(end),
      ...pageInfo(args, total, changes.length),
      changes,
    };
  },
});
