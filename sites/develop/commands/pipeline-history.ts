import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { pageArgs } from "@/core/paging.ts";
import { parseDuration } from "@/core/time.ts";
import { describeStatus, formatSeconds, JOB_STATUS, queryPage } from "../cicd.ts";

const recordSchema = z.object({
  id: z.number(),
  success: z.number(),
  templateId: z.union([z.string(), z.number()]).nullish(),
  runPipelineName: z.string().nullish(),
  branchName: z.string().nullish(),
  commit: z.string().nullish(),
  remark: z.string().nullish(),
  userName: z.string().nullish(),
  startTime: z.string().nullish(),
  endTime: z.string().nullish(),
  currentTask: z.object({ name: z.string().nullish() }).nullish(),
});

export default defineCommand({
  description: "查看流水线执行记录，从新到旧；jobId 用于 pipeline get 和 logs",
  access: "read",
  args: z.object({
    app: z.string().min(1).describe("应用 ID，用 app search 查找"),
    pipeline: z.string().optional().describe("流水线 ID，用 pipeline list 查找，默认全部"),
    status: z
      .enum(["success", "failed", "running", "queued", "queue-full", "canceled"])
      .optional()
      .describe("只看某种状态"),
    since: z.string().optional().describe("最近多久，如 2h、7d，默认不限"),
    ...pageArgs(),
  }),
  async run({ args }) {
    const now = Date.now();
    const { summary, records } = await queryPage(
      "/pipeline/getExecutionHistory",
      recordSchema,
      args,
      {
        templateId: args.pipeline,
        status: args.status && JOB_STATUS[args.status].code,
        ...(args.since ? { startTime: now - parseDuration(args.since), endTime: now } : {}),
      },
    );
    const jobs = records.map((record) => ({
      jobId: record.id,
      ...describeStatus(JOB_STATUS, record.success),
      pipelineId: record.templateId,
      pipeline: record.runPipelineName,
      lastStage: record.currentTask?.name,
      branch: record.branchName,
      commit: record.commit,
      remark: record.remark,
      user: record.userName,
      start: formatSeconds(record.startTime),
      end: formatSeconds(record.endTime),
    }));
    return { ...summary, jobs };
  },
});
