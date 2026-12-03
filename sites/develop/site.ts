import { defineSite } from "@/core/define.ts";
import { auth } from "./client.ts";
import appSearch from "./commands/app-search.ts";
import logsFields from "./commands/logs-fields.ts";
import logsSearch from "./commands/logs-search.ts";

export default defineSite({
  auth,
  groups: {
    app: { description: "应用", commands: { search: appSearch } },
    logs: { description: "应用日志", commands: { search: logsSearch, fields: logsFields } },
  },
});
