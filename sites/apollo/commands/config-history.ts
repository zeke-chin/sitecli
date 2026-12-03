import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { formatTime, parseDuration } from "@/core/time.ts";
import {
  assertNamespace,
  displayArgs,
  fetchCommits,
  fetchConfig,
  normalizeTime,
  portalLink,
  targetArgs,
} from "../client.ts";
import { parseChanges } from "../config.ts";

export default defineCommand({
  description: "查看配置变更记录，从新到旧；是编辑记录，不代表已发布",
  access: "read",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().default("application").describe("命名空间"),
    key: z.string().optional().describe("只看 key 包含该文本的变更，不区分大小写"),
    since: z.string().default("30d").describe("最近多久，如 2h、7d"),
    limit: z.number().int().min(1).default(20).describe("最多返回几次提交"),
    ...displayArgs,
  }),
  async run({ args }) {
    const begin = Date.now() - parseDuration(args.since);
    const { namespaces } = await fetchConfig(args.env, args);
    assertNamespace(args.namespace, namespaces);

    const keyword = args.key?.toLowerCase() ?? "";
    const commits = [];
    let finished = false;
    // 多取一条，用来判断是否还有更多。
    for (let page = 0; !finished && commits.length <= args.limit; page++) {
      const batch = await fetchCommits(args.env, args, args.namespace, page);
      finished = batch.length === 0;
      for (const commit of batch) {
        const time = new Date(normalizeTime(commit.dataChangeLastModifiedTime)).getTime();
        if (time < begin) {
          finished = true;
          break;
        }
        const changes = parseChanges(commit.changeSets, args).filter(({ key }) =>
          key.toLowerCase().includes(keyword),
        );
        if (changes.length > 0) {
          commits.push({ time: formatTime(time), by: commit.dataChangeLastModifiedBy, changes });
        }
      }
    }
    const returned = commits.slice(0, args.limit);
    return {
      link: portalLink(args.env, args),
      namespace: args.namespace,
      start: formatTime(begin),
      returned: returned.length,
      hasMore: commits.length > returned.length,
      commits: returned,
    };
  },
});
