import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { type ConfigItem, displayArgs, fetchConfig, portalLink, targetArgs } from "../client.ts";
import { diffItems, display } from "../config.ts";

const pending = (items: ConfigItem[]) =>
  items
    .filter(({ unpublished, deleted }) => unpublished || deleted)
    .map(({ namespace, key, deleted }) => ({ namespace, key, deleted }));

export default defineCommand({
  description: "对比 QA 和线上的配置；含未发布的草稿，见 unpublished",
  access: "read",
  args: z.object({ ...targetArgs, ...displayArgs }),
  async run({ args }) {
    // 依次请求：两个 Portal 共用登录态，避免同时登录。
    const qa = await fetchConfig("qa", args);
    const ol = await fetchConfig("ol", args);
    const { onlyInQa, different, onlyInOl } = diffItems(qa.items, ol.items);
    const brief = ({ namespace, key, value, modifiedBy, modifiedAt }: ConfigItem) => ({
      namespace,
      key,
      value: display(key, value, args),
      modifiedBy,
      modifiedAt,
    });
    const side = ({ key, value, modifiedBy, modifiedAt }: ConfigItem) => ({
      value: display(key, value, args),
      modifiedBy,
      modifiedAt,
    });
    return {
      links: { qa: portalLink("qa", args), ol: portalLink("ol", args) },
      namespacesOnlyInQa: qa.namespaces.filter((name) => !ol.namespaces.includes(name)),
      namespacesOnlyInOl: ol.namespaces.filter((name) => !qa.namespaces.includes(name)),
      onlyInQa: onlyInQa.map(brief),
      different: different.map((pair) => ({
        namespace: pair.qa.namespace,
        key: pair.qa.key,
        qa: side(pair.qa),
        ol: side(pair.ol),
      })),
      onlyInOl: onlyInOl.map(brief),
      unpublished: { qa: pending(qa.items), ol: pending(ol.items) },
    };
  },
});
