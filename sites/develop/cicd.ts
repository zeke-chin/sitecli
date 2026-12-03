import { z } from "zod";
import { CliError } from "@/core/errors.ts";
import { formatTime } from "@/core/time.ts";
import { ENV_IDS, get, post } from "./client.ts";

export const CICD = "/dev-console/cicd/api";

/** 流水线状态，4 只在前端代码里见过。 */
export const JOB_STATUS = {
  success: { code: 0, text: "执行成功" },
  failed: { code: 1, text: "执行失败" },
  running: { code: 2, text: "执行中" },
  queued: { code: 3, text: "队列中" },
  "queue-full": { code: 4, text: "队列已满" },
  canceled: { code: 5, text: "已取消" },
} as const;

/** 发布状态，与流水线状态是两套编号。 */
export const DEPLOY_STATUS = {
  approving: { code: 1, text: "审批中" },
  rejected: { code: 2, text: "审批未通过" },
  pending: { code: 3, text: "待发布" },
  deploying: { code: 4, text: "发布中" },
  success: { code: 5, text: "发布成功" },
  failed: { code: 6, text: "发布失败" },
  canceled: { code: 7, text: "已取消" },
  paused: { code: 8, text: "已暂停" },
  "rolled-back": { code: 9, text: "已回退" },
} as const;

type StatusTable = Record<string, { code: number; text: string }>;

/** 同时返回状态码和含义，调用方不用记对照表。 */
export function describeStatus(table: StatusTable, status: number | null) {
  const found = Object.values(table).find(({ code }) => code === status);
  return { status, statusText: found?.text ?? "未知" };
}

export function envName(id: string | number | null | undefined): string | null {
  if (id === null || id === undefined) return null;
  const found = Object.entries(ENV_IDS).find(([, value]) => value === String(id));
  return found?.[0] ?? String(id);
}

/** 平台用秒级时间戳字符串，没开始时是 "0" 或空。 */
export function formatSeconds(value: string | number | null | undefined): string | null {
  const seconds = Number(value ?? 0);
  return seconds > 0 ? formatTime(seconds * 1000) : null;
}

/** 支持报告编号、发布记录里的 pipelineJobId 和报告页网址。 */
export function parseJobId(text: string): string {
  const id = /\/pipeline\/report\/([^/?#]+)/.exec(text)?.[1] ?? text;
  if (!id || id.includes("/")) {
    throw new CliError("USAGE", `报告编号有误: ${text}`, "填编号或流水线报告页的网址");
  }
  return id;
}

const seconds = z.union([z.string(), z.number()]).nullish();
const jobSchema = z.object({
  jobId: z.number(),
  appName: z.string(),
  status: z.number(),
  branchName: z.string().nullish(),
  commit: z.string().nullish(),
  description: z.string().nullish(),
  userName: z.string().nullish(),
  templateId: z.number().nullish(),
  startTime: seconds,
  endTime: seconds,
  stageDTO: z.array(
    z.object({
      stageName: z.string(),
      task: z.array(z.looseObject({ name: z.string().nullish(), taskNodeID: z.string() })),
    }),
  ),
});
const detailSchema = z.looseObject({
  status: z.number(),
  startTime: seconds,
  endTime: seconds,
  env: z.union([z.string(), z.number()]).nullish(),
  cluster: z.string().nullish(),
  imageName: z.string().nullish(),
  imageTag: z.string().nullish(),
});

function toTask(task: z.output<typeof jobSchema>["stageDTO"][number]["task"][number]) {
  // 状态在 imageBuilder、containerRelease 等子对象里，名字随任务类型变化。
  const detail = Object.values(task)
    .map((value) => detailSchema.safeParse(value).data)
    .find((value) => value !== undefined);
  const image = detail?.imageName ? `${detail.imageName}:${detail.imageTag ?? ""}` : undefined;
  return {
    name: task.name ?? "",
    nodeId: task.taskNodeID,
    ...describeStatus(JOB_STATUS, detail?.status ?? null),
    start: formatSeconds(detail?.startTime),
    end: formatSeconds(detail?.endTime),
    ...(detail?.env ? { env: envName(detail.env), cluster: detail.cluster } : {}),
    ...(image ? { image } : {}),
  };
}

const SEVERITY = [1, 2, 5, 4, 3, null, 0];

/** 阶段里有多个任务时，取最需要关注的状态：失败、执行中、已取消、排队、未知、成功。 */
export function stageStatus(tasks: { status: number | null }[]): number | null {
  return SEVERITY.find((code) => tasks.some(({ status }) => status === code)) ?? null;
}

export async function fetchJob(text: string) {
  const id = parseJobId(text);
  // 报告不存在时平台返回 code 0 和字段全为 null 的对象。
  const data = await get(
    `${CICD}/pipeline/getPipelineJobDetails`,
    z.union([jobSchema, z.object({ jobId: z.null() })]),
    { id },
  );
  if (data.jobId === null) throw new CliError("USAGE", `流水线报告 ${id} 不存在`, "检查报告编号");
  const stages = data.stageDTO.map(({ stageName, task }) => {
    const tasks = task.map(toTask);
    return { name: stageName, ...describeStatus(JOB_STATUS, stageStatus(tasks)), tasks };
  });
  return { ...data, stages };
}

export type Stage = Awaited<ReturnType<typeof fetchJob>>["stages"][number];

/** 不指定阶段时：失败 > 执行中 > 已取消 > 最后一个成功的。 */
export function pickStage<T extends { status: number | null }>(stages: T[]): T | undefined {
  for (const code of [1, 2, 5]) {
    const found = stages.find(({ status }) => status === code);
    if (found) return found;
  }
  return stages.findLast(({ status }) => status === 0) ?? stages[0];
}

/** 应用不存在时平台返回空列表，查到 0 条时用它区分「没有记录」和「应用不存在」。 */
export async function assertApp(app: string): Promise<void> {
  const { records } = await post(
    `${CICD}/app/queryAppPage`,
    z.object({ records: z.array(z.object({ appId: z.string() })).nullable() }),
    { keyWord: app, orAll: true, current: 1, size: 20 },
  );
  if (records?.some(({ appId }) => appId === app)) return;
  throw new CliError("USAGE", `应用 ${app} 不存在`, "用 sitecli develop app search --all 查找");
}

export const pageArgs = {
  page: z.number().int().min(1).default(1).describe("页码"),
  limit: z.number().int().min(1).max(100).default(20).describe("每页条数"),
};

/** 分页查询，结果为空时确认应用存在。 */
export async function queryPage<T>(
  path: string,
  record: z.ZodType<T>,
  { app, page, limit }: { app: string; page: number; limit: number },
  query: Record<string, unknown> = {},
) {
  const { total, records: found } = await post(
    CICD + path,
    z.object({ total: z.number(), records: z.array(record).nullable() }),
    { ...query, appId: app, current: page, size: limit },
  );
  if (total === 0) await assertApp(app);
  const records = found ?? [];
  const hasMore = page * limit < total;
  return { summary: { total, page, returned: records.length, hasMore }, records };
}
