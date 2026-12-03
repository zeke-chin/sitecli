import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { findTemplate, templateArg, toField } from "../ticket-form.ts";

export default defineCommand({
  description: "查看一种工单要填哪些字段，remoteChoices 为 true 的用 ticket options 查可选值",
  access: "read",
  positional: ["template"],
  args: z.object({ template: templateArg }),
  async run({ args }) {
    const { id, name, hint, application_schema: schema } = await findTemplate(args.template);
    return { id, name, hint, fields: Object.entries(schema).map(toField) };
  },
});
