import { expect, test } from "bun:test";
import { type ConfigItem, normalizeTime } from "../sites/apollo/client.ts";
import { diffItems, display, parseChanges } from "../sites/apollo/config.ts";

const masked = { showSecrets: false, full: false };

test.each([
  ["db.password", "abc", "******"],
  ["openai.api-key", "abc", "******"],
  ["accessKey", "abc", "******"],
  ["db.password", "", ""],
  ["redis.url", "redis://:p1@host:6379/0", "redis://:******@host:6379/0"],
  [
    "jdbc",
    "jdbc:mysql://h/db?user=a&password=p1&x=1",
    "jdbc:mysql://h/db?user=a&password=******&x=1",
  ],
  ["content", '{"token": "p1", "name": "n"}', '{"token": ******, "name": "n"}'],
  ["timeout", "3000", "3000"],
])("敏感值打码: %s = %s", (key, value, expected) => {
  expect(display(key, value, masked)).toBe(expected);
  expect(display(key, value, { showSecrets: true, full: true })).toBe(value);
});

const item = (namespace: string, key: string, value: string): ConfigItem => ({
  namespace,
  key,
  value,
  comment: "",
  modifiedBy: "",
  modifiedAt: "",
  unpublished: false,
  deleted: false,
});

test("对比用原始值，命名空间不同的同名 key 不混淆", () => {
  const qa = [item("a", "same", "1"), item("a", "password", "x"), item("a", "new", "1")];
  const ol = [item("a", "same", "1"), item("a", "password", "y"), item("b", "new", "1")];
  const result = diffItems(qa, ol);
  expect(result.onlyInQa).toEqual([item("a", "new", "1")]);
  expect(result.different.map((pair) => pair.qa.key)).toEqual(["password"]);
  expect(result.onlyInOl).toEqual([item("b", "new", "1")]);
});

test("解析变更记录", () => {
  const changeSets = JSON.stringify({
    createItems: [
      { key: "a", value: "1" },
      { key: "", value: "" },
    ],
    updateItems: [{ oldItem: { key: "pwd", value: "1" }, newItem: { key: "pwd", value: "2" } }],
    deleteItems: [{ key: "c", value: "3" }],
  });
  expect(parseChanges(changeSets, masked)).toEqual([
    { type: "create", key: "a", new: "1" },
    { type: "update", key: "pwd", old: "******", new: "******" },
    { type: "delete", key: "c", old: "3" },
  ]);
  expect(() => parseChanges("不是 JSON", masked)).toThrow("结构有变化");
});

test("时区补上冒号", () => {
  expect(normalizeTime("2026-10-13T16:11:16.000+0800")).toBe("2026-10-13T16:11:16.000+08:00");
});
