import { CliError } from "./errors.ts";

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
