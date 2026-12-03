import { z } from "zod";
import { CliError } from "@/core/errors.ts";
import type { ConfigItem } from "./client.ts";

const MASK = "******";
const MAX_TEXT = 500;
const SECRET_WORDS =
  "pass(?:word|wd)?|pwd|secret|token|private|credential|api[._-]?key|access[._-]?key|app[._-]?key";
const SECRET_KEY = new RegExp(`${SECRET_WORDS}|(?:^|[._-])key$|ak$|sk$`, "i");
/** 值里形如 password=xxx、"token": "xxx" 的片段，用于 JSON、YAML 和连接串。 */
const SECRET_PAIR = new RegExp(
  `((?:${SECRET_WORDS})[\\w.-]*["']?\\s*[:=]\\s*)("[^"]*"|'[^']*'|[^\\s,;&}"']+)`,
  "gi",
);
/** 连接串里的 //user:password@host。 */
const URL_PASSWORD = /(:\/\/[^\s:/@]*:)[^\s/@]+@/g;

export interface Display {
  showSecrets: boolean;
  full: boolean;
}

/** 展示用的值：敏感内容打码（启发式，不保证完全），长文本截断。 */
export function display(key: string, value: string, { showSecrets, full }: Display): string {
  let text = value;
  if (!showSecrets && value !== "") {
    if (SECRET_KEY.test(key)) return MASK;
    text = value.replace(URL_PASSWORD, `$1${MASK}@`).replace(SECRET_PAIR, `$1${MASK}`);
  }
  return full || text.length <= MAX_TEXT
    ? text
    : `${text.slice(0, MAX_TEXT)}…(共 ${text.length} 字符)`;
}

const id = ({ namespace, key }: ConfigItem) => JSON.stringify([namespace, key]);

/** 按命名空间和 key 对比两个环境，比较的是原始值。 */
export function diffItems(qa: ConfigItem[], ol: ConfigItem[]) {
  const olItems = new Map(ol.map((item) => [id(item), item]));
  const qaIds = new Set(qa.map(id));
  return {
    onlyInQa: qa.filter((item) => !olItems.has(id(item))),
    different: qa.flatMap((item) => {
      const other = olItems.get(id(item));
      return other && other.value !== item.value ? [{ qa: item, ol: other }] : [];
    }),
    onlyInOl: ol.filter((item) => !qaIds.has(id(item))),
  };
}

const changedItem = z.object({ key: z.string().nullish(), value: z.string().nullish() });
const changeSetsSchema = z.object({
  createItems: z.array(changedItem).default([]),
  updateItems: z.array(z.object({ oldItem: changedItem, newItem: changedItem })).default([]),
  deleteItems: z.array(changedItem).default([]),
});

/** 解析一次提交里的变更，changeSets 是 JSON 字符串。 */
export function parseChanges(changeSets: string, options: Display) {
  let json: unknown;
  try {
    json = JSON.parse(changeSets);
  } catch {
    json = undefined;
  }
  const parsed = changeSetsSchema.safeParse(json);
  if (!parsed.success) throw new CliError("SITE_CHANGED", "Apollo 变更记录的结构有变化");

  const { createItems, updateItems, deleteItems } = parsed.data;
  const show = ({ key, value }: z.infer<typeof changedItem>) =>
    display(key ?? "", value ?? "", options);
  return [
    ...createItems.map((item) => ({ type: "create", key: item.key ?? "", new: show(item) })),
    ...updateItems.map(({ oldItem, newItem }) => ({
      type: "update",
      key: newItem.key ?? "",
      old: show(oldItem),
      new: show(newItem),
    })),
    ...deleteItems.map((item) => ({ type: "delete", key: item.key ?? "", old: show(item) })),
  ].filter(({ key }) => key !== "");
}
