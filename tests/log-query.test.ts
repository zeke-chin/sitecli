import { expect, test } from "bun:test";
import { collect, type Hit, toFilters } from "../sites/develop/log-query.ts";
import { formatTime, parseDuration, parseTime } from "@/core/time.ts";

test("解析时长和时间", () => {
  expect(parseDuration("2h")).toBe(7_200_000);
  expect(() => parseDuration("2x")).toThrow("时长格式有误");
  expect(parseTime("1796265132532")).toBe(1796265132532);
  expect(parseTime(formatTime(1796265132532))).toBe(1796265132532);
  expect(() => parseTime("昨天")).toThrow("时间格式有误");
});

test("同字段的过滤值合并，值里可以有等号", () => {
  expect(toFilters(["level=ERROR", "level=WARNING", "thread!=a=b"])).toEqual([
    { field: "level", type: 1, value: ["ERROR", "WARNING"], logicType: 1 },
    { field: "thread", type: 2, value: ["a=b"], logicType: 1 },
  ]);
  expect(() => toFilters(["level"])).toThrow("过滤条件格式有误");
});

/** 模拟平台：闭区间、每页最多 3 条。 */
function fakeLogs(times: number[]) {
  const all: Hit[] = times.map((log_time, index) => ({ _id: `${index}`, _source: { log_time } }));
  return (order: "asc" | "desc") => async (begin: number, end: number) => {
    const matched = all
      .filter(({ _source: { log_time } }) => log_time >= begin && log_time <= end)
      .toSorted((a, b) => (a._source.log_time - b._source.log_time) * (order === "asc" ? 1 : -1));
    return { total: matched.length, hits: matched.slice(0, 3) };
  };
}

test.each(["asc", "desc"] as const)("跨页取全并去重: %s", async (order) => {
  const times = [1, 2, 3, 3, 4, 5, 6, 7];
  const range = { begin: 0, end: 10, order, limit: 100 };
  const { total, hits } = await collect(range, fakeLogs(times)(order));
  expect(total).toBe(8);
  expect(hits.map((hit) => hit._source.log_time)).toEqual(
    order === "asc" ? times : times.toReversed(),
  );
});

test("达到 limit 即停止，同一毫秒超过单页上限时不会死循环", async () => {
  const range = { begin: 0, end: 10, order: "desc" as const, limit: 4 };
  expect((await collect(range, fakeLogs([1, 2, 3, 4, 5, 6])("desc"))).hits).toHaveLength(4);
  expect((await collect(range, fakeLogs([5, 5, 5, 5, 5])("desc"))).hits).toHaveLength(3);
});
