import { z } from "zod";
import { CliError } from "@/core/errors.ts";
import { post } from "./client.ts";
import { PROCESS } from "./tickets.ts";

const text = z.string().nullish();
const choice = z.tuple([z.union([z.string(), z.number(), z.boolean()]), z.unknown()]);

const fieldSchema = z.looseObject({
  type: z.string(),
  label: text,
  required: z.boolean().nullish(),
  many: z.boolean().nullish(),
  default: z.unknown().optional(),
  help_text: text,
  disabled: z.boolean().nullish(),
  // 数组是固定选项，字符串是远程选项的脚本名。
  choices: z.union([z.string(), z.array(choice)]).nullish(),
  remote_search: z.boolean().nullish(),
  childs: z.record(z.string(), z.looseObject({ type: z.string(), label: text })).nullish(),
});

const templateSchema = z.object({
  id: z.number(),
  name: z.string(),
  group__name: text,
  hint: text,
  jump_url: text,
  application_schema: z.record(z.string(), fieldSchema),
});

export type Field = z.output<typeof fieldSchema>;
export type Template = z.output<typeof templateSchema>;
type Values = Record<string, unknown>;

export const templateArg = z
  .string()
  .min(1)
  .describe("工单类型的 ID 或完整名称，用 ticket templates 查找");
export const setArg = z
  .array(z.string())
  .default([])
  .describe("字段=值；单选写值或显示名，多选用逗号分隔，Group 写 JSON");

export async function fetchTemplates(): Promise<Template[]> {
  const { results } = await post(
    `${PROCESS}/getWdpOpenTempList`,
    z.object({ results: z.array(templateSchema) }),
    {},
  );
  return results;
}

export async function findTemplate(key: string): Promise<Template> {
  const templates = await fetchTemplates();
  const found = templates.find(({ id, name }) => String(id) === key || name === key);
  if (!found) {
    throw new CliError("USAGE", `没有能发起的工单类型: ${key}`, "用 ticket templates 查找");
  }
  return found;
}

export interface Choice {
  value: string | number | boolean;
  label: unknown;
}

/** 远程选项依赖前面已填的字段，values 里的单选要是 {label, value}。 */
export async function fetchChoices(
  field: Field,
  values: Values,
  query?: string,
): Promise<Choice[]> {
  const { choices } = field;
  if (Array.isArray(choices)) return choices.map(([value, label]) => ({ value, label }));
  if (!choices) return [];
  const result = await post(
    `${PROCESS}/optionalValue/${encodeURIComponent(choices)}/choices`,
    z.object({ msg_code: z.string(), message: text, data: z.array(choice).nullish() }),
    { all_args: values, input_value: field.remote_search ? query : undefined },
  );
  if (result.msg_code !== "0000") {
    throw new CliError(
      "UPSTREAM",
      `取「${field.label}」的可选值失败: ${result.message ?? result.msg_code}`,
      "先用 --set 填它前面的字段",
    );
  }
  return (result.data ?? []).map(([value, label]) => ({ value, label }));
}

async function pick(key: string, field: Field, values: Values, input: string): Promise<Choice> {
  const choices = await fetchChoices(field, values, input);
  const found = choices.filter(({ value, label }) => String(value) === input || label === input);
  const [first] = found;
  if (!first || found.length > 1) {
    throw new CliError(
      "USAGE",
      `${key} ${first ? "匹配到多个选项" : "没有选项"}: ${input}`,
      `用 ticket options <工单类型> --field ${key} 查看可选值，再填选项的 value`,
    );
  }
  return { label: first.label, value: first.value };
}

async function convert(key: string, field: Field, values: Values, input: string): Promise<unknown> {
  if (field.type === "Group") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch {
      parsed = undefined;
    }
    const valid = field.many
      ? Array.isArray(parsed)
      : typeof parsed === "object" && !Array.isArray(parsed);
    if (!parsed || !valid) {
      throw new CliError(
        "USAGE",
        `${key} 要写 JSON ${field.many ? "数组" : "对象"}`,
        "单选的子字段写 {label, value}",
      );
    }
    return parsed;
  }
  if (field.type === "MultipleChoice") {
    const parts = input
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    return Promise.all(parts.map((part) => pick(key, field, values, part)));
  }
  if (!field.many) {
    if (field.type === "Choice") return pick(key, field, values, input);
    if (field.type === "Char" || field.type === "IPAddress") return input;
    if (field.type === "Boolean" && (input === "true" || input === "false"))
      return input === "true";
    if (field.type === "Boolean") throw new CliError("USAGE", `${key} 只能填 true 或 false`);
  }
  // 其余类型没有真实样本，不猜提交格式。
  throw new CliError("USAGE", `${key} 的类型 ${field.type} 还不支持`, "请用户在平台页面上发起");
}

/** 把 --set 转成页面提交的格式。按表单顺序处理，远程选项能用上前面的字段。 */
export async function buildForm({ application_schema: schema }: Template, set: string[]) {
  const inputs = new Map<string, string>();
  for (const item of set) {
    const index = item.indexOf("=");
    const key = item.slice(0, index);
    if (index < 1 || !schema[key]) {
      throw new CliError(
        "USAGE",
        `--set 有误: ${item}`,
        `写成 字段=值，字段有: ${Object.keys(schema).join(", ")}`,
      );
    }
    if (schema[key].disabled) throw new CliError("USAGE", `${key} 在页面上不能修改`);
    inputs.set(key, item.slice(index + 1));
  }
  const values: Values = {};
  for (const [key, field] of Object.entries(schema)) {
    const fallback = field.default;
    const input =
      inputs.get(key) ??
      (typeof fallback === "string" || typeof fallback === "number" ? String(fallback) : "");
    if (input !== "") values[key] = await convert(key, field, values, input);
    else if (field.type === "Boolean") values[key] = fallback === true;
  }
  const missing = Object.entries(schema)
    .filter(([key, { required }]) => {
      const value = values[key];
      return required && (value === undefined || (Array.isArray(value) && value.length === 0));
    })
    .map(([key]) => key);
  return { values, missing };
}

export const toField = ([key, field]: [string, Field]) => ({
  key,
  label: field.label,
  type: field.type,
  required: field.required === true,
  many: field.many === true,
  default: field.default ?? null,
  help: field.help_text,
  ...(Array.isArray(field.choices)
    ? { choices: field.choices.map(([value, label]) => ({ value, label })) }
    : {}),
  ...(typeof field.choices === "string"
    ? { remoteChoices: true, searchable: field.remote_search === true }
    : {}),
  ...(field.childs
    ? {
        children: Object.entries(field.childs).map(([name, child]) => ({
          key: name,
          label: child.label,
          type: child.type,
        })),
      }
    : {}),
});
