import { CookieJar } from "tough-cookie";
import { z } from "zod";
import type { SiteAuth } from "@/core/define.ts";
import type { Env } from "@/core/env.ts";
import { CliError } from "@/core/errors.ts";
import { type Fetcher, send } from "@/core/http.ts";
import { readJson } from "@/core/json.ts";
import {
  configPath,
  deleteSession,
  readAuthName,
  readCredentials,
  readSession,
  writeSession,
} from "@/core/store.ts";
import { formatTime } from "@/core/time.ts";

const HOSTS = {
  qa: "http://agent-platform-admin.app.qa.internal.weimob.com",
  ol: "http://agent-platform-admin.app.internal.weimob.com",
} satisfies Record<Env, string>;

const SITE = "agent-platform";
/** 登录态按账号分开存，换账号后不会误用旧 token。 */
const sessionName = async () => `${SITE}.${await readAuthName(SITE)}`;
/** 距离过期不足 5 分钟就重新登录。 */
const SAFETY_MS = 300_000;

const sessionSchema = z.object({
  tokens: z.partialRecord(
    z.enum(["qa", "ol"]),
    z.object({ token: z.string(), expiresAt: z.number().nullable() }),
  ),
  /** 被拒绝过的账号密码摘要，避免反复尝试导致锁号。 */
  rejected: z.string().optional(),
});
type Session = z.infer<typeof sessionSchema>;

async function loadSession(): Promise<Session> {
  return sessionSchema.safeParse(await readSession(await sessionName())).data ?? { tokens: {} };
}

/** 从 JWT 里读过期时间，读不到返回 null，此时靠 401 触发重新登录。 */
export function jwtExpiry(token: string): number | null {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    const parsed = z.object({ exp: z.number() }).safeParse(payload);
    return parsed.success ? parsed.data.exp * 1000 : null;
  } catch {
    return null;
  }
}

export class PlatformClient implements SiteAuth {
  readonly #logins = new Map<Env, Promise<string>>();

  constructor(readonly fetcher?: Fetcher) {}

  #send(env: Env, path: string, init: Parameters<typeof send>[2]) {
    const options = { origins: [HOSTS[env]], fetcher: this.fetcher };
    return send(new CookieJar(), HOSTS[env] + path, init, options);
  }

  async #login(env: Env, force: boolean): Promise<string> {
    const credentials = await readCredentials(await readAuthName(SITE));
    const digest = new Bun.CryptoHasher("sha256")
      .update(JSON.stringify([credentials.username, credentials.password]))
      .digest("hex");
    const hint = `请用户核对 ${configPath()} 中的账号密码`;
    if (!force && (await loadSession()).rejected === digest) {
      throw new CliError("AUTH_REQUIRED", "账号密码上次已被拒绝，为避免锁号不再自动尝试", hint);
    }

    const response = await this.#send(env, "/v1/auth/login", { method: "POST", json: credentials });
    const body: unknown = await response.json().catch(() => undefined);
    if (response.status >= 400 && response.status < 500) {
      await writeSession(await sessionName(), { ...(await loadSession()), rejected: digest });
      throw new CliError("AUTH_REQUIRED", `${env} 登录被拒绝 (HTTP ${response.status})`, hint);
    }
    if (!response.ok) throw new CliError("UPSTREAM", `${env} 登录返回 HTTP ${response.status}`);
    const parsed = z.object({ token: z.string() }).safeParse(body);
    if (!parsed.success) throw new CliError("SITE_CHANGED", "登录响应结构有变化");

    const { token } = parsed.data;
    const { tokens } = await loadSession();
    tokens[env] = { token, expiresAt: jwtExpiry(token) };
    await writeSession(await sessionName(), { tokens });
    return token;
  }

  /** 并发请求同时发现失效时只登录一次。 */
  #renew(env: Env): Promise<string> {
    const running = this.#logins.get(env);
    if (running) return running;
    const login = this.#login(env, false).finally(() => this.#logins.delete(env));
    this.#logins.set(env, login);
    return login;
  }

  async #token(env: Env): Promise<string> {
    const saved = (await loadSession()).tokens[env];
    const valid = saved && (saved.expiresAt === null || saved.expiresAt - SAFETY_MS > Date.now());
    return valid ? saved.token : this.#renew(env);
  }

  async login(): Promise<void> {
    await this.#login("qa", true);
    await this.#login("ol", true);
  }

  logout = async () => deleteSession(await sessionName());

  async status() {
    const { tokens } = await loadSession();
    const describe = (env: Env) => {
      const saved = tokens[env];
      const expiresAt = saved?.expiresAt ?? null;
      return {
        loggedIn: saved !== undefined && (expiresAt === null || expiresAt > Date.now()),
        expiresAt: expiresAt === null ? null : formatTime(expiresAt),
      };
    };
    return { qa: describe("qa"), ol: describe("ol"), config: configPath() };
  }

  async get<T>(
    env: Env,
    tenant: string,
    path: string,
    query: Record<string, string | undefined>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, value);
    }
    const request = (token: string) =>
      this.#send(env, `${path}?${params.toString()}`, {
        headers: { authorization: `Bearer ${token}`, "x-tenant-id": tenant },
      });

    const token = await this.#token(env);
    let response = await request(token);
    if (response.status === 401) {
      // 其他并发请求可能已经换过 token，先用新的。
      const current = (await loadSession()).tokens[env]?.token;
      response = await request(current && current !== token ? current : await this.#renew(env));
      if (response.status === 401) {
        throw new CliError("AUTH_REQUIRED", `重新登录后 ${env} 仍提示未登录`);
      }
    }

    const body = await readJson(response);
    if (!response.ok) {
      const detail = z.object({ detail: z.unknown() }).safeParse(body).data?.detail;
      const reason = detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 300)}`;
      if (response.status === 403) {
        throw new CliError(
          "USAGE",
          `${env} 没有权限${reason}`,
          `当前租户是 ${tenant}，检查 --tenant`,
        );
      }
      throw new CliError(
        "UPSTREAM",
        `${env} 返回 HTTP ${response.status}${reason}`,
        "服务端偶尔返回 500，可以重试或缩小 --since",
      );
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new CliError("SITE_CHANGED", `响应结构有变化: ${z.prettifyError(parsed.error)}`);
    }
    return parsed.data;
  }
}

export const client = new PlatformClient();
