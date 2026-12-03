import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { describeStatus, fetchJob, formatSeconds, JOB_STATUS } from "../cicd.ts";

export default defineCommand({
  description: "查看一次流水线执行的状态，包括每个阶段和任务",
  access: "read",
  positional: ["job"],
  args: z.object({
    job: z.string().min(1).describe("报告编号或报告页网址，编号用 pipeline history 查找"),
  }),
  async run({ args }) {
    const job = await fetchJob(args.job);
    return {
      jobId: job.jobId,
      app: job.appName,
      pipelineId: job.templateId,
      ...describeStatus(JOB_STATUS, job.status),
      branch: job.branchName,
      commit: job.commit,
      remark: job.description,
      user: job.userName,
      start: formatSeconds(job.startTime),
      end: formatSeconds(job.endTime),
      stages: job.stages,
    };
  },
});
