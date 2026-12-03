import { z } from "zod";

/** 翻页参数。min 用于平台有最小每页条数的接口，否则翻页会错位。 */
export const pageArgs = ({ min = 1, max = 100, limit = 20 } = {}) => ({
  page: z.number().int().min(1).default(1).describe("页码，hasMore 为 true 时加 1 继续看"),
  limit: z.number().int().min(min).max(max).default(limit).describe(`每页条数，${min}-${max}`),
});

/** 翻页结果的统一字段，total 为 null 表示总数未知。 */
export const pageInfo = (
  { page, limit }: { page: number; limit: number },
  total: number | null,
  returned: number,
  hasMore = total !== null && page * limit < total,
) => ({ total, page, returned, hasMore });
