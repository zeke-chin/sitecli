import type { Registry } from "@/core/define.ts";

/** 网站注册表，新增网站时加一项。 */
export const registry: Registry = {
  develop: {
    description: "微盟开发平台：搜索应用、查询应用日志",
    load: async () => (await import("./develop/site.ts")).default,
  },
};
