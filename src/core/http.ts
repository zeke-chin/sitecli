import type { CookieJar } from "tough-cookie";
import { CliError } from "./errors.ts";

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export interface HttpOptions {
  /** 允许访问的 origin，凭证不会发往其他地方。 */
  origins: string[];
  fetcher?: Fetcher;
  timeoutMs?: number;
}

/** 带 cookie 的单次请求，不自动跟随重定向。 */
export async function send(
  jar: CookieJar,
  url: string,
  init: { method?: string; headers?: Record<string, string>; json?: unknown },
  { origins, fetcher = fetch, timeoutMs = 60_000 }: HttpOptions,
): Promise<Response> {
  const { origin, host } = new URL(url);
  if (!origins.includes(origin)) {
    throw new CliError("SITE_CHANGED", `拒绝访问未声明的地址: ${origin}`);
  }

  const cookie = await jar.getCookieString(url);
  const headers: Record<string, string> = { ...init.headers };
  if (cookie) headers.cookie = cookie;
  if (init.json !== undefined) headers["content-type"] = "application/json";

  let response: Response;
  try {
    response = await fetcher(url, {
      method: init.method ?? "GET",
      headers,
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    // 只输出域名，URL 里可能有 ticket。
    const reason = error instanceof Error ? error.name : "未知错误";
    throw new CliError("UPSTREAM", `请求 ${host} 失败 (${reason})`, "检查内网或 VPN 是否连通");
  }

  for (const value of response.headers.getSetCookie()) {
    await jar.setCookie(value, url, { ignoreError: true });
  }
  if (response.status === 429) throw new CliError("RATE_LIMITED", `${host} 限流，请稍后重试`);
  return response;
}
