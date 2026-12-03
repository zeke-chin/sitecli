import { z } from "zod";
import { CliError } from "./errors.ts";

interface CommandSpec<S extends z.ZodObject> {
  description: string;
  /** write 操作默认只预览，加 --yes 才执行。 */
  access: "read" | "write";
  args: S;
  /** 可以不写选项名、按位置传入的参数，只支持字符串。 */
  positional?: (keyof S["shape"] & string)[];
  run(ctx: { args: z.output<S> }): Promise<unknown>;
}

export interface SiteCommand {
  description: string;
  access: "read" | "write";
  args: z.ZodObject;
  positional: string[];
  /** 校验参数，返回校验后的参数和待执行的操作。 */
  prepare(raw: unknown): { args: unknown; run: () => Promise<unknown> };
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

export function defineCommand<S extends z.ZodObject>(spec: CommandSpec<S>): SiteCommand {
  return {
    description: spec.description,
    access: spec.access,
    args: spec.args,
    positional: spec.positional ?? [],
    prepare(raw) {
      const parsed = spec.args.safeParse(raw);
      if (!parsed.success) throw new CliError("USAGE", z.prettifyError(parsed.error));
      const args = parsed.data;
      return { args, run: () => spec.run({ args }) };
    },
  };
}

export function defineSite(site: Site): Site {
  return site;
}
