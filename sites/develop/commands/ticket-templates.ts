import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { fetchTemplates } from "../ticket-form.ts";

export default defineCommand({
  description: "列出能发起的工单类型",
  access: "read",
  positional: ["keyword"],
  args: z.object({ keyword: z.string().optional().describe("按名称、分组和说明过滤") }),
  async run({ args }) {
    const templates = (await fetchTemplates())
      .map(({ id, name, group__name: group, hint }) => ({ id, name, group, hint }))
      .filter((item) => `${item.name} ${item.group} ${item.hint}`.includes(args.keyword ?? ""));
    return { total: templates.length, templates };
  },
});
