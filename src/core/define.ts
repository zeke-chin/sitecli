import type { z } from "zod";
import { CliError } from "./errors.ts";
import { toKebab } from "./options.ts";

interface CommandSpec<S extends z.ZodObject> {
  description: string;
  /** 显示在 --help 末尾，只用来说明一般流程以外的特殊处理。 */
  notes?: string;
  /** write 操作默认只预览，加 --yes 才执行。 */
  access: "read" | "write";
  args: S;
  /** 可以不写选项名、按位置传入的参数，只支持字符串。 */
  positional?: (keyof S["shape"] & string)[];
  run(ctx: { args: z.output<S> }): Promise<unknown>;
}

export interface SiteCommand {
  description: string;
  notes?: string;
  access: "read" | "write";
  args: z.ZodObject;
  positional: string[];
  /** 校验参数，返回校验后的参数和待执行的操作。 */
  prepare(raw: Record<string, unknown>): { args: unknown; run: () => Promise<unknown> };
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

export function defineCommand<S extends z.ZodObject>(spec: CommandSpec<S>): SiteCommand {
  return {
    description: spec.description,
    notes: spec.notes,
    access: spec.access,
    args: spec.args,
    positional: spec.positional ?? [],
    prepare(raw) {
      const parsed = spec.args.safeParse(raw);
      if (!parsed.success) {
        const message = describeIssues(parsed.error, raw, spec.positional ?? []);
        throw new CliError("USAGE", message, "加 --help 查看用法");
      }
      const args = parsed.data;
      return { args, run: () => spec.run({ args }) };
    },
  };
}

export function defineSite(site: Site): Site {
  return site;
}
