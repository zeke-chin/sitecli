import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { pageArgs } from "@/core/paging.ts";
import { describeStatus, formatSeconds, JOB_STATUS, queryPage } from "../cicd.ts";

const recordSchema = z.object({
  id: z.number(),
  pipelineName: z.string(),
  description: z.string().nullish(),
  jobId: z.number().nullish(),
  status: z.number().nullish(),
  branchName: z.string().nullish(),
  userName: z.string().nullish(),
  startTime: z.string().nullish(),
});

export default defineCommand({
  description: "列出应用的流水线和最近一次执行，pipelineId 用于 pipeline history 的 --pipeline",
  access: "read",
  args: z.object({
    app: z.string().min(1).describe("应用 ID，用 app search 查找"),
    ...pageArgs(),
  }),
  async run({ args }) {
    const path = "/pipeline/getPipelineTemplateList";
    const { summary, records } = await queryPage(path, recordSchema, args);
    const pipelines = records.map((record) => ({
      pipelineId: record.id,
      name: record.pipelineName,
      description: record.description,
      lastJob: record.jobId
        ? {
            jobId: record.jobId,
            ...describeStatus(JOB_STATUS, record.status ?? null),
            branch: record.branchName,
            user: record.userName,
            start: formatSeconds(record.startTime),
          }
        : null,
    }));
    return { ...summary, pipelines };
  },
});
