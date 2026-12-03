import { expect, test } from "bun:test";
import { parseChanges } from "../sites/apollo/changes.ts";
import { normalizeTime } from "../sites/apollo/client.ts";

test("解析变更记录，保留原始值", () => {
  const changeSets = JSON.stringify({
    createItems: [
      { key: "a", value: "1" },
      { key: "", value: "" },
    ],
    updateItems: [{ oldItem: { key: "pwd", value: "1" }, newItem: { key: "pwd", value: "2" } }],
    deleteItems: [{ key: "c", value: "3" }],
  });
  expect(parseChanges(changeSets)).toEqual([
    { type: "create", key: "a", new: "1" },
    { type: "update", key: "pwd", old: "1", new: "2" },
    { type: "delete", key: "c", old: "3" },
  ]);
  expect(() => parseChanges("不是 JSON")).toThrow("结构有变化");
});

test("时区补上冒号", () => {
  expect(normalizeTime("2026-10-13T16:11:16.000+0800")).toBe("2026-10-13T16:11:16.000+08:00");
});
