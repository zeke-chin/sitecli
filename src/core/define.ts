import type { z } from "zod";
import { CliError } from "./errors.ts";
import { toKebab } from "./options.ts";

interface BaseSpec<S extends z.ZodObject> {
  description: string;
  /** 显示在 --help 末尾，只用来说明一般流程以外的特殊处理。 */
  notes?: string;
  args: S;
  /** 可以不写选项名、按位置传入的参数，只支持字符串。 */
  positional?: (keyof S["shape"] & string)[];
}

interface ReadSpec<S extends z.ZodObject> extends BaseSpec<S> {
  access: "read";
  /** 结果过大时也照常输出，用于已经写了文件、报错会误导的命令。 */
  allowLarge?: boolean;
  run(ctx: { args: z.output<S> }): Promise<unknown>;
}

export interface WritePlan {
  /** 将要做的改动，预览和执行时都会输出。 */
  plan: unknown;
  /** 真正写入；没有需要做的改动时不返回。 */
  execute?: () => Promise<unknown>;
}

interface WriteSpec<S extends z.ZodObject> extends BaseSpec<S> {
  access: "write";
  /** 只能查询和校验，不能写入：不加 --yes 时也会执行。 */
  plan(ctx: { args: z.output<S> }): Promise<WritePlan>;
}

type CommandSpec<S extends z.ZodObject> = ReadSpec<S> | WriteSpec<S>;

export interface SiteCommand {
  description: string;
  allowLarge: boolean;
  notes?: string;
  access: "read" | "write";
  args: z.ZodObject;
  positional: string[];
  /** 校验参数并运行；写操作只有 confirmed 为 true 才真正写入。 */
  run(raw: Record<string, unknown>, confirmed: boolean): Promise<unknown>;
}

export interface SiteAuth {
  login(): Promise<void>;
  logout(): Promise<void>;
  status(): Promise<unknown>;
}

export interface CommandGroup {
  description: string;
  commands: Record<string, SiteCommand>;
}

export interface Site {
  auth?: SiteAuth;
  /** 按资源分组，命令形如 sitecli <网站> <资源> <动作>；auth 由框架提供。 */
  groups: Record<string, CommandGroup>;
}

export interface SiteEntry {
  description: string;
  /** 按需加载，单个网站出错不影响其他网站。 */
  load: () => Promise<Site>;
}

export type Registry = Record<string, SiteEntry>;

/** 把 zod 的校验问题转成以命令行参数名表述的提示。 */
function describeIssues(error: z.ZodError, raw: Record<string, unknown>, positional: string[]) {
  const lines = error.issues.map(({ path, message }) => {
    const key = String(path[0]);
    const name = positional.includes(key) ? `<${key}>` : `--${toKebab(key)}`;
    return raw[key] === undefined ? `缺少 ${name}` : `${name}: ${message}`;
  });
  return lines.join("；");
}

/** 写请求发出后才失败时，平台可能已经生效，重试会造成重复写入。 */
function unknownOutcome(error: unknown): unknown {
  const known = error instanceof CliError;
  if (known && (error.code === "USAGE" || error.code === "AUTH_REQUIRED")) return error;
  const message = error instanceof Error ? error.message : String(error);
  const hint = "写入可能已经生效，先查询核对，不要直接重试";
  return new CliError(
    known ? error.code : "INTERNAL",
    message,
    known && error.hint ? `${hint}；${error.hint}` : hint,
  );
}

async function runWrite({ plan, execute }: WritePlan, confirmed: boolean) {
  const dryRun = !confirmed;
  if (!execute) return { dryRun, executed: false, plan, hint: "没有需要执行的改动" };
  if (dryRun) return { dryRun, executed: false, plan, hint: "确认无误后加 --yes 执行" };
  try {
    return { dryRun, executed: true, plan, result: await execute() };
  } catch (error) {
    throw unknownOutcome(error);
  }
}

export function defineCommand<S extends z.ZodObject>(spec: CommandSpec<S>): SiteCommand {
  return {
    description: spec.description,
    // 写操作已经执行，结果必须输出。
    allowLarge: spec.access === "write" || spec.allowLarge === true,
    notes: spec.notes,
    access: spec.access,
    args: spec.args,
    positional: spec.positional ?? [],
    async run(raw, confirmed) {
      const parsed = spec.args.safeParse(raw);
      if (!parsed.success) {
        const message = describeIssues(parsed.error, raw, spec.positional ?? []);
        throw new CliError("USAGE", message, "加 --help 查看用法");
      }
      const args = parsed.data;
      if (spec.access === "read") return spec.run({ args });
      return runWrite(await spec.plan({ args }), confirmed);
    },
  };
}

export function defineSite(site: Site): Site {
  return site;
}
