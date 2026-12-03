import { CliError } from "@/core/errors.ts";

const UNITS: Record<string, number> = { s: 1e3, m: 60e3, h: 3600e3, d: 86400e3 };

export function parseDuration(text: string): number {
  const match = /^(\d+)([smhd])$/.exec(text);
  const unit = UNITS[match?.[2] ?? ""];
  if (!match || !unit) throw new CliError("USAGE", `时长格式有误: ${text}`, "例如 30m、2h、7d");
  return Number(match[1]) * unit;
}

/** 支持毫秒时间戳、ISO 时间和 "2026-12-03 10:00:00"（按本机时区）。 */
export function parseTime(text: string): number {
  const time = /^\d{13}$/.test(text) ? Number(text) : new Date(text).getTime();
  if (Number.isNaN(time)) {
    throw new CliError("USAGE", `时间格式有误: ${text}`, '例如 "2026-12-03 10:00:00"');
  }
  return time;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** 本机时区的 ISO 时间，可以直接用于 --start 和 --end。 */
export function formatTime(time: number): string {
  const offset = -new Date(time).getTimezoneOffset();
  const minutes = Math.abs(offset);
  const zone = `${offset < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  return new Date(time + offset * 60e3).toISOString().replace("Z", zone);
}

export interface Filter {
  field: string;
  /** 1 属于，2 不属于。 */
  type: 1 | 2;
  value: string[];
  logicType: 1;
}

/** 把 "字段=值" 和 "字段!=值" 转成平台的过滤条件，同字段的多个值合并。 */
export function toFilters(expressions: string[]): Filter[] {
  const filters = new Map<string, Filter>();
  for (const expression of expressions) {
    const match = /^([\w.@]+)(!?=)(.+)$/s.exec(expression);
    const [, field, operator, value] = match ?? [];
    if (!field || !value) {
      throw new CliError("USAGE", `过滤条件格式有误: ${expression}`, "用 字段=值 或 字段!=值");
    }
    const key = field + operator;
    const existing = filters.get(key);
    if (existing) existing.value.push(value);
    else filters.set(key, { field, type: operator === "=" ? 1 : 2, value: [value], logicType: 1 });
  }
  return [...filters.values()];
}

export interface Hit {
  _id: string;
  _source: { log_time: number } & Record<string, unknown>;
}

export interface Page {
  total: number;
  hits: Hit[];
}

/**
 * 平台每次最多返回 500 条且不支持翻页，只能用最后一条的时间继续查。
 * 时间边界是闭区间，交界处会重复，按 _id 去重。
 */
export async function collect(
  range: { begin: number; end: number; order: "asc" | "desc"; limit: number },
  fetchPage: (begin: number, end: number) => Promise<Page>,
): Promise<{ total: number; hits: Hit[] }> {
  let { begin, end } = range;
  let total: number | undefined;
  const hits = new Map<string, Hit>();

  while (true) {
    const page = await fetchPage(begin, end);
    total ??= page.total;
    const before = hits.size;
    for (const hit of page.hits) hits.set(hit._id, hit);

    const last = page.hits.at(-1);
    const done = !last || page.hits.length >= page.total || hits.size >= range.limit;
    // 没有新增说明同一毫秒的日志超过单页上限，无法继续往后取。
    if (done || hits.size === before) break;
    if (range.order === "desc") end = last._source.log_time;
    else begin = last._source.log_time;
  }
  return { total, hits: [...hits.values()].slice(0, range.limit) };
}
