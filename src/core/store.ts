import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import template from "../../example.config.toml" with { type: "text" };
import { CliError } from "./errors.ts";

/** 配置和登录态目录，可用 SITECLI_HOME 覆盖。 */
export const homePath = (...parts: string[]) =>
  join(process.env.SITECLI_HOME ?? join(homedir(), ".config", "sitecli"), ...parts);

export const configPath = () => homePath("config.toml");

async function readIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** 先写临时文件再改名，避免多个进程同时运行时读到半截内容。 */
async function writePrivate(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, content, { mode: 0o600 });
  await rename(temp, path);
}

const credentialsSchema = z.object({ username: z.string().min(1), password: z.string().min(1) });
export type Credentials = z.infer<typeof credentialsSchema>;

/** 读取 config.toml，文件不存在时返回 undefined。 */
async function readConfig(): Promise<unknown> {
  const path = configPath();
  const text = await readIfExists(path);
  if (text === undefined) return undefined;
  await chmod(path, 0o600);
  try {
    return Bun.TOML.parse(text);
  } catch {
    // 不带上原始错误，避免把密码所在行输出出去。
    throw new CliError("USAGE", "config.toml 格式有误", `请用户检查 ${path} 的 TOML 语法`);
  }
}

const sitesSchema = z.object({
  sites: z
    .record(
      z.string(),
      z.looseObject({ enabled: z.boolean().default(true), auth: z.string().min(1).optional() }),
    )
    .default({}),
});

function configError(error: z.ZodError, prefix = ""): CliError {
  const fields = error.issues.map(({ path }) => prefix + path.join(".")).join(", ");
  return new CliError("USAGE", `config.toml 配置有误: ${fields}`, `请用户检查 ${configPath()}`);
}

async function readSites() {
  const parsed = sitesSchema.safeParse((await readConfig()) ?? {});
  if (!parsed.success) throw configError(parsed.error);
  return parsed.data.sites;
}

/** 配置里声明并启用的站点。 */
export async function readEnabledSites(): Promise<Set<string>> {
  const sites = Object.entries(await readSites());
  return new Set(sites.filter(([, { enabled }]) => enabled).map(([name]) => name));
}

/** 说明站点为什么不能用；还没有配置文件时生成模板。 */
export async function siteDisabledError(site: string): Promise<CliError> {
  const path = configPath();
  if ((await readConfig()) === undefined) {
    await writePrivate(path, template);
    return new CliError(
      "AUTH_REQUIRED",
      "还没有配置，已生成模板",
      `请用户在 ${path} 中填写账号密码`,
    );
  }
  const hint = `需要时请用户在 ${path} 的 [sites.${site}] 中启用`;
  return new CliError("USAGE", `站点 ${site} 没有启用`, hint);
}

/** 读取站点自己的配置 [sites.<site>]，默认值由 schema 提供。 */
export async function readSiteConfig<T>(site: string, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse((await readSites())[site] ?? {});
  if (!parsed.success) throw configError(parsed.error, `sites.${site}.`);
  return parsed.data;
}

/** 站点声明使用的账号名，必须显式声明。 */
export async function readAuthName(site: string): Promise<string> {
  const auth = (await readSites())[site]?.auth;
  if (auth) return auth;
  const hint = `请用户在 ${configPath()} 的 [sites.${site}] 中加上 auth = "账号名"`;
  throw new CliError("AUTH_REQUIRED", `站点 ${site} 没有声明用哪套账号`, hint);
}

/** 读取 [auth.<name>] 的账号密码。 */
export async function readCredentials(name: string): Promise<Credentials> {
  const schema = z.object({ auth: z.object({ [name]: credentialsSchema }) });
  const credentials = schema.safeParse(await readConfig()).data?.auth[name];
  if (credentials) return credentials;
  const hint = `请用户在 ${configPath()} 的 [auth.${name}] 中填写 username 和 password`;
  throw new CliError("AUTH_REQUIRED", `账号 ${name} 没有配置完整`, hint);
}

const sessionPath = (name: string) => homePath("sessions", `${name}.json`);

export async function readSession(name: string): Promise<unknown> {
  const text = await readIfExists(sessionPath(name));
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const writeSession = (name: string, data: unknown) =>
  writePrivate(sessionPath(name), JSON.stringify(data));

export const deleteSession = (name: string) => rm(sessionPath(name), { force: true });
