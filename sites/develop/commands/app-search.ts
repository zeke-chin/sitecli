import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { post } from "../client.ts";

const pageSchema = z.object({
  // 没有结果时 total 和 records 都是 null。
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
    page: z.number().int().min(1).default(1).describe("页码"),
  }),
  async run({ args }) {
    const { total, records } = await post("/dev-console/cicd/api/app/queryAppPage", pageSchema, {
      keyWord: args.keyword,
      orAll: args.all,
      current: args.page,
      size: 20,
    });
    const apps = (records ?? []).map(({ appId, description, projectAlias }) => ({
      appId,
      description,
      project: projectAlias,
    }));
    return { total: total ?? 0, page: args.page, returned: apps.length, apps };
  },
});
