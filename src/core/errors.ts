/** 错误码与进程退出码的对应关系，agent 依赖它判断下一步，不要随意改动已有值。 */
export const EXIT_CODES = {
  INTERNAL: 1,
  USAGE: 2,
  AUTH_REQUIRED: 3,
  SITE_CHANGED: 4,
  RATE_LIMITED: 5,
  UPSTREAM: 6,
} as const;

export type ErrorCode = keyof typeof EXIT_CODES;

export class CliError extends Error {
  override name = "CliError";

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly hint?: string,
  ) {
    super(message);
  }
}
