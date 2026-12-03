import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";
import { post } from "../client.ts";
import { buildForm, findTemplate, setArg, templateArg } from "../ticket-form.ts";
import { fetchTickets, PROCESS, toTicket } from "../tickets.ts";

const recent = async () =>
  (await fetchTickets({ type: 0, current: 1, size: 10 })).results.map(toTicket);

export default defineCommand({
  description: "发起工单，会通知审批人",
  notes: `说明:
  以当前登录账号的名义发起。先用 ticket form 看字段，不加 --yes 预览，把内容给用户确认后再执行。
  平台不返回工单号，执行后从「我发起的」里找新增的同类工单，找不到时 ticketId 为 null，不要重复发起。`,
  access: "write",
  positional: ["template"],
  args: z.object({ template: templateArg, set: setArg }),
  async plan({ args }) {
    const template = await findTemplate(args.template);
    const { values, missing } = await buildForm(template, args.set);
    if (missing.length > 0) {
      throw new CliError("USAGE", `缺少必填字段: ${missing.join(", ")}`, "用 --set 字段=值 填写");
    }
    const { id, name, hint } = template;
    return {
      plan: { action: "create", template: { id, name, hint }, values },
      async execute() {
        const before = new Set((await recent()).map(({ ticketId }) => ticketId));
        await post(`${PROCESS}/create/workOrder`, z.unknown(), {
          templateId: id,
          templateMap: values,
        });
        const after = await recent().catch(() => []);
        const created = after.find((item) => !before.has(item.ticketId) && item.template === name);
        return {
          submitted: true,
          ticketId: created?.ticketId ?? null,
          statusText: created?.statusText,
        };
      },
    };
  },
});
