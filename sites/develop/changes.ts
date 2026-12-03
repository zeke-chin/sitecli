import { z } from "zod";
import { CliError } from "@/core/errors.ts";
import { parseJsonExact } from "@/core/json.ts";
import { formatTime } from "@/core/time.ts";

const text = z.string().nullish();

export const changeSchema = z.object({
  auditEventCode: z.string(),
  auditEventDesc: text,
  auditEventTime: z.string(),
  userName: text,
  userNickname: text,
  clue: z.object({ env: text, cluster: text }).nullish(),
  externalData: text,
});

const publishSchema = z.object({
  imageName: text,
  branch: text,
  commitId: text,
  publishDesc: text,
});

/** 流水线发布的明细带 id，走审批的线上发布只有 recordId，都等于发布记录的 deployId。 */
const deploySchema = z.object({ id: z.number().nullish(), recordId: z.number().nullish() });

/** 流水线触发的记录是 data，页面操作触发的是 request 和 response。 */
const externalSchema = z.looseObject({
  data: z.unknown().optional(),
  request: z.looseObject({ body: z.unknown().optional() }).nullish(),
  response: z
    .looseObject({ errcode: z.union([z.string(), z.number()]).nullish(), errmsg: text })
    .nullish(),
});

const ENV_NAMES: Record<string, string> = { qa: "qa", pl: "pl", online: "ol" };

function parseExternal(value: string | null | undefined) {
  if (!value) return {};
  try {
    return externalSchema.parse(parseJsonExact(value));
  } catch {
    throw new CliError("SITE_CHANGED", "变更记录的 externalData 结构有变化");
  }
}

export function toChange(item: z.output<typeof changeSchema>, full: boolean) {
  const { data, request, response } = parseExternal(item.externalData);
  const detail = data ?? request?.body;
  const publish = publishSchema.safeParse(detail).data;
  const deploy =
    item.auditEventCode === "cicd#ExecutePublish" ? deploySchema.safeParse(detail).data : undefined;
  const env = item.clue?.env;
  const failed = response?.errcode != null && String(response.errcode) !== "0";
  return {
    time: formatTime(Date.parse(item.auditEventTime)),
    env: env ? (ENV_NAMES[env] ?? env) : null,
    cluster: item.clue?.cluster,
    user: item.userNickname ?? item.userName,
    event: item.auditEventDesc ?? item.auditEventCode,
    eventCode: item.auditEventCode,
    deployId: deploy?.recordId ?? deploy?.id,
    image: publish?.imageName,
    branch: publish?.branch,
    commit: publish?.commitId,
    remark: publish?.publishDesc,
    ...(failed ? { error: response?.errmsg ?? String(response?.errcode) } : {}),
    // 不返回 response.data，登录终端的记录里它是令牌。
    ...(full ? { detail: detail ?? null } : {}),
  };
}
