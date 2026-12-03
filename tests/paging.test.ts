import { expect, test } from "bun:test";
import { pageInfo } from "@/core/paging.ts";

test.each([
  [1, 45, true],
  [2, 45, true],
  [3, 45, false],
  [2, 40, false],
  [1, 0, false],
  [9, null, false],
])("第 %d 页、共 %p 条时 hasMore 为 %p", (page, total, hasMore) => {
  expect(pageInfo({ page, limit: 20 }, total, 0).hasMore).toBe(hasMore);
});
