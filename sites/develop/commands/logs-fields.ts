import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { post, resolveTarget, targetArgs } from "../client.ts";

const PORTAL = "/galaxy/apiService/logcenter/portal";

export default defineCommand({
  description: "列出日志可过滤的字段，或某个字段的候选值",
  access: "read",
  args: z.object({
    ...targetArgs,
    valuesOf: z.string().optional().describe("字段名，填了则返回它的候选值"),
  }),
  async run({ args }) {
    const { headers } = await resolveTarget(args);
    if (args.valuesOf) {
      return post(
        `${PORTAL}/suggestions`,
        z.array(z.unknown()),
        { appid: args.app, field: args.valuesOf, query: "" },
        headers,
      );
    }
    const { fields } = await post(
      `${PORTAL}/fields`,
      z.object({ fields: z.array(z.object({ name: z.string(), type: z.string() })) }),
      { appid: args.app },
      headers,
    );
    return fields;
  },
});
