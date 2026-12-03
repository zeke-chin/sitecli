import { defineSite } from "@/core/define.ts";
import { auth } from "./client.ts";
import appSearch from "./commands/app-search.ts";
import deployHistory from "./commands/deploy-history.ts";
import logsFields from "./commands/logs-fields.ts";
import logsSearch from "./commands/logs-search.ts";
import pipelineGet from "./commands/pipeline-get.ts";
import pipelineHistory from "./commands/pipeline-history.ts";
import pipelineList from "./commands/pipeline-list.ts";
import pipelineLogs from "./commands/pipeline-logs.ts";

export default defineSite({
  auth,
  groups: {
    app: { description: "应用", commands: { search: appSearch } },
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
  },
});
