import type { ConfigItem } from "./client.ts";

/** 按命名空间分组，保留页面上的顺序；hideEmpty 时去掉没有配置项的命名空间。 */
export function groupByNamespace(names: string[], items: ConfigItem[], hideEmpty: boolean) {
  const groups = names.map((name) => {
    const own = items.filter(({ namespace }) => namespace === name);
    return [name, own.map(({ namespace: _namespace, ...item }) => item)] as const;
  });
  return Object.fromEntries(groups.filter(([, group]) => !hideEmpty || group.length > 0));
}
