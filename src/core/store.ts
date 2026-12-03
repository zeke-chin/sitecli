import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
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

/** 读取 [auth.<name>] 的账号密码；文件不存在时生成模板。 */
export async function readCredentials(name: string): Promise<Credentials> {
  const path = configPath();
  const hint = `请用户在 ${path} 的 [auth.${name}] 中填写 username 和 password`;
  const config = await readConfig();
  if (config === undefined) {
    await writePrivate(path, `[auth.${name}]\nusername = ""\npassword = ""\n`);
    throw new CliError("AUTH_REQUIRED", "还没有配置账号密码", hint);
  }
  const parsed = z.object({ auth: z.object({ [name]: credentialsSchema }) }).safeParse(config);
  const credentials = parsed.data?.auth[name];
  if (!credentials) throw new CliError("AUTH_REQUIRED", "账号密码未填写完整", hint);
  return credentials;
}

/** 读取网站自己的配置段 [<site>]，没有该段时按空对象校验，默认值由 schema 提供。 */
export async function readSiteConfig<T>(site: string, schema: z.ZodType<T>): Promise<T> {
  const sections = z.record(z.string(), z.unknown()).safeParse(await readConfig()).data;
  const parsed = schema.safeParse(sections?.[site] ?? {});
  if (parsed.success) return parsed.data;
  const fields = parsed.error.issues.map(({ path }) => path.join(".")).join(", ");
  throw new CliError("USAGE", `[${site}] 配置有误: ${fields}`, `请用户检查 ${configPath()}`);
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
