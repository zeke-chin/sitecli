import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";
import { buildForm, fetchChoices, findTemplate, setArg, templateArg } from "../ticket-form.ts";

export default defineCommand({
  description: "查看工单表单里某个字段的可选值",
  notes: `说明:
  有的字段依赖前面的字段（如集群依赖应用），先用 --set 填好前面的。
  searchable 的字段平台只返回一部分，用 --query 搜索。`,
  access: "read",
  positional: ["template"],
  args: z.object({
    template: templateArg,
    field: z.string().min(1).describe("字段的 key，用 ticket form 查看"),
    query: z.string().optional().describe("搜索关键词，只对 searchable 的字段有效"),
    set: setArg,
  }),
  async run({ args }) {
    const template = await findTemplate(args.template);
    const field = template.application_schema[args.field];
    if (!field) throw new CliError("USAGE", `没有字段 ${args.field}`, "用 ticket form 查看字段");
    const { values } = await buildForm(template, args.set);
    const choices = await fetchChoices(field, values, args.query);
    return { field: args.field, returned: choices.length, choices };
  },
});
