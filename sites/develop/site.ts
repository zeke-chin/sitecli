import { defineSite } from "@/core/define.ts";
import { auth } from "./client.ts";
import appChanges from "./commands/app-changes.ts";
import appEvents from "./commands/app-events.ts";
import appPods from "./commands/app-pods.ts";
import appSearch from "./commands/app-search.ts";
import deployHistory from "./commands/deploy-history.ts";
import logsFields from "./commands/logs-fields.ts";
import logsSearch from "./commands/logs-search.ts";
import pipelineGet from "./commands/pipeline-get.ts";
import pipelineHistory from "./commands/pipeline-history.ts";
import pipelineList from "./commands/pipeline-list.ts";
import pipelineLogs from "./commands/pipeline-logs.ts";
import ticketApprove from "./commands/ticket-approve.ts";
import ticketCancel from "./commands/ticket-cancel.ts";
import ticketCreate from "./commands/ticket-create.ts";
import ticketExecute from "./commands/ticket-execute.ts";
import ticketForm from "./commands/ticket-form.ts";
import ticketGet from "./commands/ticket-get.ts";
import ticketList from "./commands/ticket-list.ts";
import ticketOptions from "./commands/ticket-options.ts";
import ticketReject from "./commands/ticket-reject.ts";
import ticketRemind from "./commands/ticket-remind.ts";
import ticketTemplates from "./commands/ticket-templates.ts";

export default defineSite({
  auth,
  groups: {
    app: {
      description: "应用：查找、Pod 状态、k8s 事件、变更记录（只读）",
      commands: { search: appSearch, pods: appPods, events: appEvents, changes: appChanges },
    },
    logs: { description: "应用日志", commands: { search: logsSearch, fields: logsFields } },
    pipeline: {
      description: "流水线：执行状态和构建日志（只读）",
      commands: {
        list: pipelineList,
        history: pipelineHistory,
        get: pipelineGet,
        logs: pipelineLogs,
      },
    },
    deploy: { description: "发布记录（只读）", commands: { history: deployHistory } },
    ticket: {
      description: "工单：查看、发起、审批、执行、撤销、催办",
      commands: {
        list: ticketList,
        get: ticketGet,
        templates: ticketTemplates,
        form: ticketForm,
        options: ticketOptions,
        create: ticketCreate,
        approve: ticketApprove,
        execute: ticketExecute,
        reject: ticketReject,
        cancel: ticketCancel,
        remind: ticketRemind,
      },
    },
  },
});
