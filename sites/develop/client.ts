import { z } from "zod";
import { CasAuth } from "@/auth/weimob-cas.ts";
import { type Env, envArg } from "@/core/env.ts";
import { CliError } from "@/core/errors.ts";
import { readJson } from "@/core/json.ts";

const ORIGIN = "http://develop.internal.weimob.com";

export const auth = new CasAuth({
  site: "develop",
  service: `${ORIGIN}/proxy/workspace/login?redirect=${encodeURIComponent(`${ORIGIN}/`)}`,
  cookieName: "EGG_SESS_CEP",
});

/** 平台内不同后端分别用 code/msg 和 errcode/errmsg；登录失效时没有 data。 */
export const envelopeSchema = z.object({
  code: z.union([z.string(), z.number()]).optional(),
  errcode: z.union([z.string(), z.number()]).optional(),
  msg: z.string().nullish(),
  errmsg: z.string().nullish(),
  message: z.string().nullish(),
  data: z.unknown().optional(),
});

type Init = Parameters<typeof auth.request>[1];

async function callOnce(path: string, init: Init) {
  const response = await auth.request(`${ORIGIN}/proxy/gateway${path}`, init);
  const body = envelopeSchema.safeParse(await readJson(response));
  // 登录失效时平台返回 HTTP 200，只能看 body。
  const expired = response.status === 401 || body.data?.code === "LOGIN_ERROR";
  return { response, body, expired };
}

/** 调用平台接口，登录失效时自动续期并重试一次。 */
async function call<T>(path: string, schema: z.ZodType<T>, init: Init): Promise<T> {
  let result = await callOnce(path, init);
  if (result.expired) {
    await auth.renew();
    result = await callOnce(path, init);
    if (result.expired) throw new CliError("AUTH_REQUIRED", "重新登录后平台仍提示未登录");
  }

  const { response, body } = result;
  if (!response.ok) throw new CliError("UPSTREAM", `${path} 返回 HTTP ${response.status}`);
  if (!body.success) throw new CliError("SITE_CHANGED", `${path} 的响应结构有变化`);

  const { code, errcode, msg, errmsg, message, data } = body.data;
  const status = code ?? errcode;
  if (String(status) !== "0") {
    throw new CliError("UPSTREAM", `${path} 报错: ${msg ?? errmsg ?? message ?? ""} (${status})`);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new CliError(
      "SITE_CHANGED",
      `${path} 的数据结构有变化: ${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

export const post = <T>(
  path: string,
  schema: z.ZodType<T>,
  json: unknown,
  headers: Record<string, string> = {},
) => call(path, schema, { method: "POST", json, headers });

/** 平台有些 GET 接口会改数据（如 pipelineDel），只用于确认过是查询的接口。 */
export const get = <T>(path: string, schema: z.ZodType<T>, query: Record<string, string>) =>
  call(`${path}?${new URLSearchParams(query).toString()}`, schema, {});

/** 平台的环境编号。 */
export const ENV_IDS = { qa: "2", ol: "4" } satisfies Record<Env, string>;

export const targetArgs = {
  app: z.string().min(1).describe("应用 ID，用 app search 查找"),
  env: envArg,
  cluster: z.string().optional().describe("集群名，应用只有一个集群时不用填"),
};

/** 确定应用所在集群，返回日志接口需要的环境 header。 */
export async function resolveTarget(target: { app: string; env: Env; cluster?: string }) {
  const envId = ENV_IDS[target.env];
  const clusters = await post(
    "/dev-console/cluster/api/k8s/cluster/get/init/list",
    z.array(z.object({ clusterName: z.string() })).nullable(),
    { appId: target.app, env: envId },
  );
  const names = (clusters ?? []).map(({ clusterName }) => clusterName);
  if (names.length === 0) {
    throw new CliError("USAGE", `${target.app} 在 ${target.env} 没有集群`, "检查应用 ID 和环境");
  }
  const cluster = target.cluster ?? (names.length === 1 ? names[0] : undefined);
  if (!cluster || !names.includes(cluster)) {
    throw new CliError("USAGE", "需要用 --cluster 指定集群", `可选: ${names.join(", ")}`);
  }
  return {
    cluster,
    headers: { "wdp-envId": envId, "custom-iam-env": envId, "wdp-cluster": cluster },
  };
}
