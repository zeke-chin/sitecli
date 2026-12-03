import { CookieJar } from "tough-cookie";
import { z } from "zod";
import type { SiteAuth } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";
import { type Fetcher, send } from "@/core/http.ts";
import {
  configPath,
  type Credentials,
  deleteSession,
  readAuthName,
  readCredentials,
  readSession,
  writeSession,
} from "@/core/store.ts";

const CAS = "https://cas.hsmob.com";

interface CasOptions {
  /** 站点名，用来在配置里查它声明的账号；同一账号的站点共用登录态。 */
  site: string;
  /** 网站接收 ticket 的地址。 */
  service: string;
  /** 网站自己的登录态 cookie。 */
  cookieName: string;
  fetcher?: Fetcher;
}

interface State {
  jar: CookieJar;
  /** 被认证中心拒绝过的账号密码摘要，用来避免反复尝试导致锁号。 */
  rejected?: string;
}

const sessionSchema = z.object({ jar: z.string(), rejected: z.string().optional() });
const loginSchema = z.object({ redirect: z.string() });
const loginErrorSchema = z.object({ error: z.number(), userMessage: z.string().nullish() });

const digest = ({ username, password }: Credentials) =>
  new Bun.CryptoHasher("sha256").update(JSON.stringify([username, password])).digest("hex");

async function readState(account: string): Promise<State> {
  const saved = sessionSchema.safeParse(await readSession(account));
  if (!saved.success) return { jar: new CookieJar() };
  try {
    return { jar: CookieJar.deserializeSync(saved.data.jar), rejected: saved.data.rejected };
  } catch {
    return { jar: new CookieJar() };
  }
}

export class CasAuth implements SiteAuth {
  #state?: Promise<State>;
  readonly #origins: string[];

  constructor(readonly options: CasOptions) {
    this.#origins = [CAS, new URL(options.service).origin];
  }

  #account = () => readAuthName(this.options.site);

  #load(): Promise<State> {
    this.#state ??= this.#account().then(readState);
    return this.#state;
  }

  /** 登录态文件由多个网站共用，只更新自己的 cookie，保留其他网站的。 */
  async #save({ jar, rejected }: State): Promise<void> {
    const account = await this.#account();
    const { jar: saved } = await readState(account);
    for (const url of [CAS, this.options.service]) {
      for (const cookie of await jar.getCookies(url)) await saved.store.putCookie(cookie);
    }
    await writeSession(account, { jar: JSON.stringify(saved.serializeSync()), rejected });
  }

  async #siteCookie() {
    const { jar } = await this.#load();
    const cookies = await jar.getCookies(this.options.service);
    return cookies.find((cookie) => cookie.key === this.options.cookieName);
  }

  async #send(url: string, init: Parameters<typeof send>[2] = {}): Promise<Response> {
    const { jar } = await this.#load();
    return send(jar, url, init, { origins: this.#origins, fetcher: this.options.fetcher });
  }

  /** 带登录态请求网站；本地没有登录态时先登录。 */
  async request(url: string, init: Parameters<typeof send>[2]): Promise<Response> {
    if (!(await this.#siteCookie())) await this.renew();
    return this.#send(url, init);
  }

  /** 先用认证中心的登录态免密续期，失败再用账号密码登录。 */
  async renew(): Promise<void> {
    const response = await this.#send(this.#loginUrl());
    const location = response.headers.get("location");
    if (location && new URL(location, CAS).searchParams.has("ticket")) {
      await this.#redeem(new URL(location, CAS).href);
      return;
    }
    await this.#passwordLogin(false);
  }

  async login(): Promise<void> {
    await this.#passwordLogin(true);
  }

  async logout(): Promise<void> {
    await deleteSession(await this.#account());
    this.#state = undefined;
  }

  async status() {
    const cookie = await this.#siteCookie();
    const expires = cookie?.expiryTime();
    return {
      loggedIn: cookie !== undefined,
      expiresAt:
        expires !== undefined && Number.isFinite(expires) ? new Date(expires).toISOString() : null,
      config: configPath(),
    };
  }

  #loginUrl = () => `${CAS}/cas/login/?service=${encodeURIComponent(this.options.service)}`;

  async #passwordLogin(force: boolean): Promise<void> {
    const credentials = await readCredentials(await this.#account());
    const state = await this.#load();
    const key = digest(credentials);
    const hint = `请用户核对 ${configPath()} 中的账号密码`;
    if (!force && state.rejected === key) {
      throw new CliError("AUTH_REQUIRED", "账号密码上次已被拒绝，为避免锁号不再自动尝试", hint);
    }

    const response = await this.#send(this.#loginUrl(), {
      method: "POST",
      json: credentials,
      headers: { referer: `${CAS}/?service=${encodeURIComponent(this.options.service)}` },
    });
    const body: unknown = await response.json().catch(() => undefined);

    const failure = loginErrorSchema.safeParse(body);
    if (failure.success) {
      state.rejected = key;
      await this.#save(state);
      const { error, userMessage } = failure.data;
      throw new CliError("AUTH_REQUIRED", `登录被拒绝: ${userMessage ?? ""} (${error})`, hint);
    }
    if (!response.ok) throw new CliError("UPSTREAM", `认证中心返回 HTTP ${response.status}`);
    const success = loginSchema.safeParse(body);
    if (!success.success) throw new CliError("SITE_CHANGED", "认证中心的登录响应结构有变化");

    state.rejected = undefined;
    await this.#redeem(new URL(success.data.redirect, CAS).href);
  }

  /** 用 ticket 换网站自己的登录态。 */
  async #redeem(url: string): Promise<void> {
    // 带着仍有效的旧 cookie 时网站不会重新下发，先清掉才能确认拿到的是新登录态。
    const { jar } = await this.#load();
    const previous = await this.#siteCookie();
    if (previous) await jar.store.removeCookie(previous.domain, previous.path, previous.key);

    const response = await this.#send(url);
    const issued = response.headers
      .getSetCookie()
      .some((value) => value.startsWith(`${this.options.cookieName}=`));
    if (!issued) throw new CliError("SITE_CHANGED", "登录后没有拿到网站的登录态");
    await this.#save(await this.#load());
  }
}
