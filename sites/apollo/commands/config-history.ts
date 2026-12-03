import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { envArg } from "@/core/env.ts";
import { pageArgs, pageInfo } from "@/core/paging.ts";
import { formatTime, parseDuration } from "@/core/time.ts";
import {
  assertNamespace,
  fetchCommits,
  fetchConfig,
  normalizeTime,
  portalLink,
  targetArgs,
} from "../client.ts";
import { parseChanges } from "../changes.ts";

export default defineCommand({
  description: "查看配置变更记录，从新到旧；是编辑记录，不代表已发布",
  access: "read",
  args: z.object({
    ...targetArgs,
    env: envArg,
    namespace: z.string().default("application").describe("命名空间"),
    key: z.string().optional().describe("只看 key 包含该文本的变更，不区分大小写"),
    since: z.string().default("30d").describe("最近多久，如 2h、7d"),
    ...pageArgs(),
  }),
  async run({ args }) {
    const begin = Date.now() - parseDuration(args.since);
    const { namespaces } = await fetchConfig(args.env, args);
    assertNamespace(args.namespace, namespaces);

    const keyword = args.key?.toLowerCase() ?? "";
    const commits = [];
    const end = args.page * args.limit;
    let finished = false;
    // 平台不能按 key 和时间过滤，从头取到这一页之后，多取一条用来判断是否还有更多。
    for (let page = 0; !finished && commits.length <= end; page++) {
      const batch = await fetchCommits(args.env, args, args.namespace, page);
      finished = batch.length === 0;
      for (const commit of batch) {
        const time = new Date(normalizeTime(commit.dataChangeLastModifiedTime)).getTime();
        if (time < begin) {
          finished = true;
          break;
        }
        const changes = parseChanges(commit.changeSets).filter(({ key }) =>
          key.toLowerCase().includes(keyword),
        );
        if (changes.length > 0) {
          commits.push({ time: formatTime(time), by: commit.dataChangeLastModifiedBy, changes });
        }
      }
    }
    const returned = commits.slice(end - args.limit, end);
    return {
      link: portalLink(args.env, args),
      namespace: args.namespace,
      start: formatTime(begin),
      ...pageInfo(args, finished ? commits.length : null, returned.length, commits.length > end),
      commits: returned,
    };
  },
});
