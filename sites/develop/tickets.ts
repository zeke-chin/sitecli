import { z } from "zod";
import { CliError } from "@/core/errors.ts";
import { readAuthName, readCredentials } from "@/core/store.ts";
import { get, post } from "./client.ts";
import { formatBeijing } from "./container.ts";

export const PROCESS = "/process/default/api/work-flow";

export const TICKET_STATUS = {
  confirmed: { code: 0, text: "已确认" },
  approving: { code: 1, text: "审批中" },
  canceled: { code: 2, text: "已撤销" },
  rejected: { code: 3, text: "被驳回" },
  "to-accept": { code: 4, text: "待接受" },
  accepted: { code: 5, text: "已接受" },
  processing: { code: 6, text: "处理中" },
  failed: { code: 7, text: "处理失败" },
  done: { code: 8, text: "已完成" },
} as const;

/** 页面只在审批中、待接受、已接受时显示「撤销」「催单」。 */
const REVOCABLE: number[] = [1, 4, 5];

const text = z.string().nullish();
const labels = z.record(z.string(), z.looseObject({ type: text, label: text }));

const rowSchema = z.object({
  id: z.number(),
  template__name: text,
  applicant__username: text,
  applicant__name: text,
  status: z.number(),
  status__display: text,
  application_time: text,
  complete_time: text,
  process_result: text,
  application_args: z.record(z.string(), z.unknown()).nullish(),
  template__application_schema: labels.nullish(),
});

/** 待办和已办的外层是审批记录，它的 id 不是工单号，工单在 workorder 里。 */
const listSchema = z.object({
  count: z.number(),
  results: z.array(
    z.union([
      z.object({ workorder: rowSchema, passed: z.boolean().nullish(), approval_time: text }),
      rowSchema,
    ]),
  ),
});

export const fetchTickets = (body: Record<string, unknown>) =>
  post(`${PROCESS}/list`, listSchema, body);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 用表单的显示名展示申请内容，密码类型的字段不输出。 */
export function describeArgs(
  args: Record<string, unknown> | null | undefined,
  schema: z.output<typeof labels> | null | undefined,
) {
  return Object.entries(args ?? {})
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([key, value]) => ({
      key,
      label: schema?.[key]?.label ?? key,
      value:
        schema?.[key]?.type === "Password"
          ? "<已隐藏>"
          : isObject(value) && "label" in value && "value" in value
            ? value.label
            : value,
    }));
}

const SUMMARY_LENGTH = 200;

export function toTicket(item: z.output<typeof listSchema>["results"][number]) {
  const row = "workorder" in item ? item.workorder : item;
  const summary = describeArgs(row.application_args, row.template__application_schema)
    .map(
      ({ label, value }) => `${label}=${typeof value === "string" ? value : JSON.stringify(value)}`,
    )
    .join(" ");
  return {
    ticketId: row.id,
    template: row.template__name,
    applicant: row.applicant__username,
    applicantName: row.applicant__name,
    status: row.status,
    statusText: row.status__display,
    created: formatBeijing(row.application_time),
    completed: formatBeijing(row.complete_time),
    result: row.process_result,
    ...("workorder" in item && item.approval_time
      ? {
          myApproval: item.passed ? "agree" : "reject",
          approvedAt: formatBeijing(item.approval_time),
        }
      : {}),
    summary:
      summary.length > SUMMARY_LENGTH
        ? `${summary.slice(0, SUMMARY_LENGTH)}…(共 ${summary.length} 字符)`
        : summary,
  };
}

const detailSchema = z.object({
  template: z.looseObject({ application_schema: labels.nullish() }),
  workOrder: z.object({
    templateName: text,
    applicantLdap: text,
    applicantName: text,
    status: z.number(),
    statusDisplay: text,
    processResult: text,
    lastErrorMsg: text,
    applicationTime: text,
    completeTime: text,
  }),
  allFlow: z.array(
    z.object({
      time: text,
      explain: text,
      description: text,
      processing: z.boolean().nullish(),
      approvers: z.array(z.string()).nullish(),
      approvers_username: z.array(z.string()).nullish(),
      // 为真时是「发起人执行」：同一个 agree 接口，点下去会真正执行变更。
      exec: z.unknown().optional(),
    }),
  ),
  applicationArgs: z.record(z.string(), z.unknown()).nullish(),
});

export type TicketDetail = z.output<typeof detailSchema>;

export const ticketIdArg = z
  .string()
  .regex(/^\d+$/, "填数字工单号")
  .describe("工单号，用 ticket list 查找");

export async function fetchTicket(id: string): Promise<TicketDetail> {
  try {
    return await get(`${PROCESS}/detail/${id}/0`, detailSchema, {});
  } catch (error) {
    // 工单不存在时平台也返回「无权限」，两者分不开。
    if (
      error instanceof CliError &&
      error.code === "UPSTREAM" &&
      error.message.includes("无权限")
    ) {
      throw new CliError("USAGE", `工单 ${id} 不存在，或者没有权限查看`, "检查工单号");
    }
    throw error;
  }
}

export function toDetail(id: string, detail: TicketDetail) {
  const { workOrder, allFlow } = detail;
  return {
    ticketId: Number(id),
    template: workOrder.templateName,
    applicant: workOrder.applicantLdap,
    applicantName: workOrder.applicantName,
    status: workOrder.status,
    statusText: workOrder.statusDisplay,
    created: formatBeijing(workOrder.applicationTime),
    completed: formatBeijing(workOrder.completeTime),
    result: workOrder.processResult,
    error: workOrder.lastErrorMsg || null,
    args: describeArgs(detail.applicationArgs, detail.template.application_schema),
    flow: allFlow.map((node) => ({
      time: formatBeijing(node.time),
      node: node.explain,
      description: node.description,
      current: node.processing === true,
      ...(node.processing
        ? { approvers: node.approvers_username ?? [], needsExecute: Boolean(node.exec) }
        : {}),
    })),
  };
}

export const fetchUsername = async () =>
  (await readCredentials(await readAuthName("develop"))).username;

export type TicketAction = "approve" | "execute" | "reject" | "cancel" | "remind";

const fail = (message: string, hint?: string): never => {
  throw new CliError("USAGE", message, hint);
};

/** 按页面的规则检查能否操作，不能时抛错。 */
export function assertAllowed(action: TicketAction, detail: TicketDetail, user: string): void {
  const { applicantLdap, status, statusDisplay } = detail.workOrder;
  const node = detail.allFlow.find(({ processing }) => processing);
  const mine = applicantLdap === user;

  if (action === "cancel" || action === "remind") {
    if (!mine) fail(`只能操作自己发起的工单，申请人是 ${applicantLdap}`);
    if (!REVOCABLE.includes(status)) fail(`工单状态是「${statusDisplay}」，不能撤销或催办`);
    return;
  }
  if (!node) return fail(`工单状态是「${statusDisplay}」，没有等待处理的节点`);
  if (action === "execute") {
    if (!node.exec) fail("当前节点是审批，不是发起人执行", "用 ticket approve");
    if (!mine) fail(`只有发起人能执行，申请人是 ${applicantLdap}`);
    return;
  }
  if (node.exec) {
    fail("当前节点是发起人执行，不是审批", "执行用 ticket execute，放弃用 ticket cancel");
  }
  const approvers = node.approvers_username ?? [];
  if (!approvers.includes(user)) {
    fail(`当前节点的审批人里没有你：${approvers.join(", ") || "无"}`);
  }
}

const PATHS = {
  approve: "agree",
  execute: "agree",
  reject: "reject",
  cancel: "cancel",
  remind: "reminder",
} satisfies Record<TicketAction, string>;

/** 生成写命令的计划，预览里带完整的工单内容。 */
export async function planAction(action: TicketAction, id: string, reason?: string) {
  const [detail, user] = await Promise.all([fetchTicket(id), fetchUsername()]);
  assertAllowed(action, detail, user);
  const query = reason ? `?${new URLSearchParams({ description: reason }).toString()}` : "";
  return {
    plan: { action, user, ...(reason ? { reason } : {}), ticket: toDetail(id, detail) },
    async execute() {
      await post(`${PROCESS}/${id}/${PATHS[action]}${query}`, z.unknown(), { id: Number(id) });
      // 写入已成功，读回失败也不能报错，否则使用者会重复操作。
      const after = await fetchTicket(id).catch(() => null);
      if (!after) return { submitted: true, after: null };
      const { status, statusText, result, error, flow } = toDetail(id, after);
      return { submitted: true, after: { status, statusText, result, error, flow } };
    },
  };
}
