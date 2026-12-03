import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CasAuth } from "@/auth/weimob-cas.ts";
import type { Fetcher } from "@/core/http.ts";

const SITE = "http://site.test";
const SERVICE = `${SITE}/login?redirect=x`;
const previousHome = process.env.SITECLI_HOME;
let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "sitecli-"));
  process.env.SITECLI_HOME = home;
});

afterEach(async () => {
  if (previousHome === undefined) delete process.env.SITECLI_HOME;
  else process.env.SITECLI_HOME = previousHome;
  await rm(home, { recursive: true });
});

const configure = (password: string) =>
  writeFile(
    join(home, "config.toml"),
    `[auth.main]\nusername = "u"\npassword = "${password}"\n[sites.site]\nauth = "main"\n[sites.other]\nauth = "main"\n`,
  );

/** 模拟认证中心：密码为 good 时登录成功，带 sessionid 时可免密换 ticket。 */
function fakeServer(redirect = `${SERVICE}&ticket=T`) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url, init) => {
    const { host, pathname } = new URL(url);
    calls.push(`${init.method} ${host}${pathname}`);
    const cookie = new Headers(init.headers).get("cookie") ?? "";
    if (host === "site.test") {
      if (pathname !== "/login") return Response.json({ cookie });
      // 与真实平台一致：已有有效登录态时不重新下发 cookie。
      if (cookie.includes("SESS=")) {
        return new Response(null, { status: 302, headers: { location: "/" } });
      }
      return new Response(null, {
        status: 302,
        headers: { location: "/", "set-cookie": "SESS=s; path=/; max-age=86400; httponly" },
      });
    }
    if (init.method === "GET") {
      const location = cookie.includes("sessionid=") ? redirect : "/?service=x";
      return new Response(null, { status: 302, headers: { location } });
    }
    const body = await new Response(init.body).text();
    if (!body.includes('"password":"good"')) {
      return Response.json({ error: 30011, userMessage: "密码错误" }, { status: 400 });
    }
    return Response.json({ redirect }, { headers: { "set-cookie": "sessionid=c; path=/" } });
  };
  const create = () => new CasAuth({ site: "site", service: SERVICE, cookieName: "SESS", fetcher });
  return { calls, create };
}

const LOGIN_POST = "POST cas.hsmob.com/cas/login/";

test("没有登录态时自动用密码登录，之后的进程复用登录态", async () => {
  await configure("good");
  const { calls, create } = fakeServer();
  const response = await create().request(`${SITE}/api`, {});
  expect(await response.json()).toEqual({ cookie: "SESS=s" });
  expect(calls).toContain(LOGIN_POST);

  calls.length = 0;
  await create().request(`${SITE}/api`, {});
  expect(calls).toEqual(["GET site.test/api"]);
  expect((await stat(join(home, "sessions/main.json"))).mode & 0o777).toBe(0o600);
  expect((await stat(join(home, "config.toml"))).mode & 0o777).toBe(0o600);
});

test("已登录时可以再次登录", async () => {
  await configure("good");
  const { create } = fakeServer();
  await create().login();
  await create().login();
  expect(await create().status()).toMatchObject({ loggedIn: true });
});

test("多个网站共用登录态文件时互不覆盖", async () => {
  await configure("good");
  const { create } = fakeServer();
  const first = create();
  const other = new CasAuth({
    site: "other",
    service: "http://other.test/login",
    cookieName: "OTHER",
    fetcher: async (url) => {
      if (new URL(url).host === "other.test") {
        return new Response(null, { status: 302, headers: { "set-cookie": "OTHER=o; path=/" } });
      }
      const location = "http://other.test/login?ticket=T";
      return new Response(null, { status: 302, headers: { location } });
    },
  });
  // 两个实例都先读到空的登录态，再先后保存。
  await first.status();
  await other.status();
  await first.login();
  await other.renew();
  expect(await create().status()).toMatchObject({ loggedIn: true });
});

test("认证中心登录态有效时免密续期", async () => {
  await configure("good");
  const { calls, create } = fakeServer();
  await create().login();
  calls.length = 0;
  await create().renew();
  expect(calls).toEqual(["GET cas.hsmob.com/cas/login/", "GET site.test/login"]);
});

test("密码被拒后不再自动重试，修改配置后恢复", async () => {
  await configure("bad");
  const { calls, create } = fakeServer();
  await expect(create().renew()).rejects.toThrow("登录被拒绝: 密码错误");
  await expect(create().renew()).rejects.toThrow("避免锁号");
  expect(calls.filter((call) => call === LOGIN_POST)).toHaveLength(1);

  await configure("good");
  await create().renew();
  expect(await create().status()).toMatchObject({ loggedIn: true });
});

test("站点没有声明账号时报错，不猜", async () => {
  await writeFile(join(home, "config.toml"), "[sites.site]\n");
  const { calls, create } = fakeServer();
  await expect(create().request(`${SITE}/api`, {})).rejects.toThrow("没有声明用哪套账号");
  expect(calls).toEqual([]);
});

test("声明不同账号的站点不共用登录态", async () => {
  await configure("good");
  const { create } = fakeServer();
  await create().login();
  await writeFile(
    join(home, "config.toml"),
    '[auth.second]\nusername = "v"\npassword = "good"\n[sites.site]\nauth = "second"\n',
  );
  expect(await create().status()).toMatchObject({ loggedIn: false });
});

test("不向未声明的地址发送 ticket", async () => {
  await configure("good");
  const { calls, create } = fakeServer("http://evil.test/?ticket=T");
  await expect(create().login()).rejects.toMatchObject({ code: "SITE_CHANGED" });
  expect(calls.some((call) => call.includes("evil.test"))).toBe(false);
});
