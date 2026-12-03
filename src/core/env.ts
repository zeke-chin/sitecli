import { z } from "zod";

/**
 * 所有网站统一的环境参数。平台内部怎么区分环境（header、不同地址、不同账号）由各网站映射，
 * 映射表用 `satisfies Record<Env, …>` 声明，保证每个环境都有对应。
 */
const envSchema = z.enum(["qa", "ol"]);

export type Env = z.infer<typeof envSchema>;

export const envArg = envSchema.default("qa").describe("环境，ol 为线上");

/** 用于按全局唯一 ID 查找的命令：不指定环境时依次查 QA 和线上。 */
export const optionalEnvArg = envSchema
  .optional()
  .describe("环境，ol 为线上；不填则先查 qa 再查 ol");
