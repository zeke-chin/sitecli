import { z } from "zod";
import { CliError } from "@/core/errors.ts";

const changedItem = z.object({ key: z.string().nullish(), value: z.string().nullish() });
const changeSetsSchema = z.object({
  createItems: z.array(changedItem).default([]),
  updateItems: z.array(z.object({ oldItem: changedItem, newItem: changedItem })).default([]),
  deleteItems: z.array(changedItem).default([]),
});

/** 解析一次提交里的变更，changeSets 是 JSON 字符串。 */
export function parseChanges(changeSets: string) {
  let json: unknown;
  try {
    json = JSON.parse(changeSets);
  } catch {
    json = undefined;
  }
  const parsed = changeSetsSchema.safeParse(json);
  if (!parsed.success) throw new CliError("SITE_CHANGED", "Apollo 变更记录的结构有变化");

  const { createItems, updateItems, deleteItems } = parsed.data;
  return [
    ...createItems.map(({ key, value }) => ({
      type: "create",
      key: key ?? "",
      new: value ?? "",
    })),
    ...updateItems.map(({ oldItem, newItem }) => ({
      type: "update",
      key: newItem.key ?? "",
      old: oldItem.value ?? "",
      new: newItem.value ?? "",
    })),
    ...deleteItems.map(({ key, value }) => ({
      type: "delete",
      key: key ?? "",
      old: value ?? "",
    })),
  ].filter(({ key }) => key !== "");
}
