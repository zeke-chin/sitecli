import { defineSite } from "@/core/define.ts";
import { client } from "./client.ts";
import traceDownload from "./commands/trace-download.ts";

export default defineSite({
  auth: client,
  groups: { trace: { description: "Agent 运行链路", commands: { download: traceDownload } } },
});
