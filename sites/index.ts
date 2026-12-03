import type { Registry } from "@/core/define.ts";

/** 网站注册表，新增网站时加一项。 */
export const registry: Registry = {
  "agent-platform": {
    description: "Agent 平台（AI Sales）：下载 session 和 trace 链路",
    load: async () => (await import("./agent-platform/site.ts")).default,
  },
  apollo: {
    description: "Apollo 配置中心：查看、对比配置和变更记录（只读）",
    load: async () => (await import("./apollo/site.ts")).default,
  },
  develop: {
    description: "微盟开发平台：搜索应用、查询应用日志",
    load: async () => (await import("./develop/site.ts")).default,
  },
};
