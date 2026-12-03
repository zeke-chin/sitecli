import type { Registry } from "@/core/define.ts";

/**
 * 网站注册表。新增网站时加一行，例如：
 * logs: { description: "日志平台", load: async () => (await import("./logs/site.ts")).default },
 */
export const registry: Registry = {};
