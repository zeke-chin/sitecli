import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { pageArgs } from "@/core/paging.ts";
import { formatTime } from "@/core/time.ts";
import { DEPLOY_STATUS, describeStatus, envName, queryPage } from "../cicd.ts";
import { ENV_IDS } from "../client.ts";

const recordSchema = z.object({
  publishId: z.number(),
  publishStatus: z.number(),
  publishTypeName: z.string().nullish(),
  env: z.union([z.string(), z.number()]),
  clusterName: z.string().nullish(),
  branch: z.string().nullish(),
  commitId: z.string().nullish(),
  imageName: z.string().nullish(),
  publishDesc: z.string().nullish(),
  userName: z.string().nullish(),
  createTime: z.string(),
  publishTime: z.string().nullish(),
  pipelineJobId: z.string().nullish(),
});

export default defineCommand({
  description: "查看应用的发布记录，从新到旧；pipelineJobId 可直接用于 pipeline get",
  access: "read",
  args: z.object({
    app: z.string().min(1).describe("应用 ID，用 app search 查找"),
    env: z.enum(["qa", "ol"]).optional().describe("环境，ol 为线上，默认全部"),
    cluster: z.string().optional().describe("集群名，默认全部"),
    status: z
      .enum([
        "approving",
        "rejected",
        "pending",
        "deploying",
        "success",
        "failed",
        "canceled",
        "paused",
        "rolled-back",
      ])
      .optional()
      .describe("只看某种状态"),
    ...pageArgs(),
  }),
  async run({ args }) {
    const { summary, records } = await queryPage(
      "/app/deploy/get/historyPage",
      recordSchema,
      args,
      {
        env: args.env && ENV_IDS[args.env],
        clusterName: args.cluster,
        // 参数名是 status；写成 publishStatus 会被静默忽略。
        status: args.status && DEPLOY_STATUS[args.status].code,
      },
    );
    const deploys = records.map((record) => ({
      deployId: record.publishId,
      ...describeStatus(DEPLOY_STATUS, record.publishStatus),
      env: envName(record.env),
      cluster: record.clusterName,
      trigger: record.publishTypeName,
      branch: record.branch,
      commit: record.commitId,
      image: record.imageName,
      remark: record.publishDesc,
      user: record.userName,
      created: formatTime(Date.parse(record.createTime)),
      duration: record.publishTime,
      pipelineJobId: record.pipelineJobId,
    }));
    return { ...summary, deploys };
  },
});
