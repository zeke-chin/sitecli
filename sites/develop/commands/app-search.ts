import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { pageArgs, pageInfo } from "@/core/paging.ts";
import { post } from "../client.ts";

const pageSchema = z.object({
  // 没有结果或翻过最后一页时，total 和 records 都是 null。
  total: z.number().nullable(),
  records: z
    .array(
      z.object({
        appId: z.string(),
        description: z.string().nullish(),
        projectAlias: z.string().nullish(),
      }),
    )
    .nullable(),
});

export default defineCommand({
  description: "模糊搜索应用，返回的 appId 用于 logs 的 --app",
  access: "read",
  positional: ["keyword"],
  args: z.object({
    keyword: z.string().optional().describe("关键词，不填则列出全部"),
    all: z.boolean().default(false).describe("搜索公司全部应用，默认只搜我的"),
    // 平台每页最少返回 10 条。
    ...pageArgs({ min: 10 }),
  }),
  async run({ args }) {
    const { total, records } = await post("/dev-console/cicd/api/app/queryAppPage", pageSchema, {
      keyWord: args.keyword,
      orAll: args.all,
      current: args.page,
      size: args.limit,
    });
    const apps = (records ?? []).map(({ appId, description, projectAlias }) => ({
      appId,
      description,
      project: projectAlias,
    }));
    const known = total ?? (args.page === 1 ? 0 : null);
    return { ...pageInfo(args, known, apps.length), apps };
  },
});
