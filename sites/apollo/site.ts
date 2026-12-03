import { defineSite } from "@/core/define.ts";
import { auth } from "./client.ts";
import configDiff from "./commands/config-diff.ts";
import configGet from "./commands/config-get.ts";
import configHistory from "./commands/config-history.ts";

export default defineSite({
  auth,
  groups: {
    config: {
      description: "应用配置",
      commands: { get: configGet, diff: configDiff, history: configHistory },
    },
  },
});
