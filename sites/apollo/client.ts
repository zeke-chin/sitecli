import { z } from "zod";
import { CasAuth } from "@/auth/weimob-cas.ts";
import type { SiteAuth } from "@/core/define.ts";
import type { Env } from "@/core/env.ts";
import { CliError } from "@/core/errors.ts";
import { readJson } from "@/core/json.ts";

/** QA 和线上是两套独立的 Portal，各有一个环境，分别登录。 */
const PORTALS = {
  qa: { base: "http://apollo.qa.internal.hsmob.com", env: "QA" },
  ol: { base: "http://apollo.internal.hsmob.com", env: "ONLINE" },
} satisfies Record<Env, { base: string; env: string }>;

const createAuth = (env: Env) =>
  new CasAuth({ site: "apollo", service: `${PORTALS[env].base}/login`, cookieName: "JSESSIONID" });
const portalAuth = { qa: createAuth("qa"), ol: createAuth("ol") };

export const auth: SiteAuth = {
  async login() {
    await portalAuth.qa.login();
    // 认证中心的登录态共用，第二个 Portal 免密即可。
    await portalAuth.ol.renew();
  },
  async logout() {
    await portalAuth.qa.logout();
    await portalAuth.ol.logout();
  },
  async status() {
    return { qa: await portalAuth.qa.status(), ol: await portalAuth.ol.status() };
  },
};

const errorSchema = z.object({ message: z.string() });

/** 登录失效时 302 跳转到认证中心。 */
const isExpired = ({ status }: Response) => status === 401 || (status >= 300 && status < 400);

async function get<T>(env: Env, path: string, schema: z.ZodType<T>): Promise<T> {
  const url = PORTALS[env].base + path;
  const request = () => portalAuth[env].request(url, { headers: { accept: "application/json" } });

  let response = await request();
  if (isExpired(response)) {
    await portalAuth[env].renew();
    response = await request();
    if (isExpired(response)) throw new CliError("AUTH_REQUIRED", "重新登录后 Apollo 仍提示未登录");
  }

  const body = await readJson(response);
  if (!response.ok) {
    const message = errorSchema.safeParse(body).data?.message ?? "";
    if (response.status === 403) {
      throw new CliError("USAGE", `${env} 上应用不存在，或没有权限`, "检查 --app，区分大小写");
    }
    if (response.status === 400) throw new CliError("USAGE", `Apollo 拒绝请求: ${message}`);
    throw new CliError("UPSTREAM", `Apollo 返回 HTTP ${response.status}: ${message}`);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new CliError("SITE_CHANGED", `Apollo 响应结构有变化: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

const itemSchema = z.object({
  key: z.string().nullish(),
  value: z.string().nullish(),
  comment: z.string().nullish(),
  dataChangeLastModifiedBy: z.string().nullish(),
  dataChangeLastModifiedTime: z.string().nullish(),
});

const namespacesSchema = z.array(
  z.object({
    baseInfo: z.object({ namespaceName: z.string() }),
    items: z.array(z.object({ item: itemSchema, isModified: z.boolean(), isDeleted: z.boolean() })),
  }),
);

export interface ConfigItem {
  namespace: string;
  key: string;
  value: string;
  comment: string;
  modifiedBy: string;
  modifiedAt: string;
  /** 有未发布的修改，此时 value 是草稿值，不是线上生效的值。 */
  unpublished: boolean;
  /** 已删除但还没发布。 */
  deleted: boolean;
}

export interface Target {
  app: string;
  cluster: string;
}

const namespacesPath = (env: Env, { app, cluster }: Target) =>
  `/apps/${encodeURIComponent(app)}/envs/${PORTALS[env].env}/clusters/${encodeURIComponent(cluster)}/namespaces`;

/** Apollo 的时区写成 +0800，补上冒号成为标准 ISO 格式。 */
export const normalizeTime = (time: string) => time.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");

export async function fetchConfig(env: Env, target: Target) {
  const namespaces = await get(env, namespacesPath(env, target), namespacesSchema);
  const items = namespaces.flatMap(({ baseInfo, items: entries }) =>
    entries.flatMap(({ item, isModified, isDeleted }): ConfigItem[] => {
      // key 为空的是空行或注释。
      if (!item.key) return [];
      return [
        {
          namespace: baseInfo.namespaceName,
          key: item.key,
          value: item.value ?? "",
          comment: item.comment ?? "",
          modifiedBy: item.dataChangeLastModifiedBy ?? "",
          modifiedAt: normalizeTime(item.dataChangeLastModifiedTime ?? ""),
          unpublished: isModified,
          deleted: isDeleted,
        },
      ];
    }),
  );
  return { namespaces: namespaces.map(({ baseInfo }) => baseInfo.namespaceName), items };
}

/** 命名空间不存在时，有的接口返回空列表，必须先校验，避免误当成没有数据。 */
export function assertNamespace(namespace: string, available: string[]): void {
  if (available.includes(namespace)) return;
  throw new CliError("USAGE", `没有命名空间 ${namespace}`, `可选: ${available.join(", ")}`);
}

const commitsSchema = z.array(
  z.object({
    changeSets: z.string(),
    dataChangeLastModifiedBy: z.string().nullish(),
    dataChangeLastModifiedTime: z.string(),
  }),
);

/** 变更记录，从新到旧分页，page 从 0 开始。 */
export const fetchCommits = (env: Env, target: Target, namespace: string, page: number) =>
  get(
    env,
    `${namespacesPath(env, target)}/${encodeURIComponent(namespace)}/commits?page=${page}&size=50`,
    commitsSchema,
  );

export const portalLink = (env: Env, { app, cluster }: Target) =>
  `${PORTALS[env].base}/config.html?#/appid=${app}&env=${PORTALS[env].env}&cluster=${cluster}`;

export const targetArgs = {
  app: z.string().min(1).describe("应用 ID，可用 sitecli develop app search 查找"),
  cluster: z.string().default("default").describe("Apollo 集群名"),
};
export const displayArgs = {
  showSecrets: z.boolean().default(false).describe("显示敏感值明文，默认打码"),
  full: z.boolean().default(false).describe("不截断长文本"),
};
