import { Command, CommanderError } from "commander";
import pkg from "../../package.json" with { type: "json" };
import type { Registry, SiteAuth, SiteCommand } from "./define.ts";
import { CliError, EXIT_CODES } from "./errors.ts";
import { toOptions } from "./options.ts";
import { readEnabledSites, siteDisabledError } from "./store.ts";

const AUTH_ACTIONS = {
  login: "用配置里的账号密码重新登录",
  status: "查看本地登录态",
  logout: "清除本地登录态",
} as const;

/** 框架命令占用的名字，网站不能使用。 */
export const RESERVED_NAMES = ["list", "help"];

export interface Output {
  out: (text: string) => void;
  err: (text: string) => void;
}

const processOutput: Output = {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
};

type Emit = (value: unknown) => void;

function toCliError(error: unknown): CliError {
  if (error instanceof CliError) return error;
  if (error instanceof CommanderError) {
    return new CliError("USAGE", error.message.replace(/^error: /, ""), "加 --help 查看用法");
  }
  return new CliError("INTERNAL", error instanceof Error ? error.message : String(error));
}

function addAuth(parent: Command, auth: SiteAuth, emit: Emit): void {
  const group = parent.command("auth").description("管理登录态，平时会自动登录，不需要手动执行");
  for (const action of ["login", "status", "logout"] as const) {
    group
      .command(action)
      .description(AUTH_ACTIONS[action])
      .action(async () => {
        if (action !== "status") await auth[action]();
        emit(await auth.status());
      });
  }
}

function addCommand(parent: Command, name: string, command: SiteCommand, emit: Emit): void {
  const sub = parent.command(name).description(command.description);
  const { positional, access } = command;
  for (const key of positional) sub.argument(`[${key}]`, command.args.shape[key]?.description);
  for (const option of toOptions(command.args, positional)) sub.addOption(option);
  if (command.notes) sub.addHelpText("after", `\n${command.notes}`);
  if (access === "write") sub.option("--yes", "确认执行；不加则只预览");

  sub.action(async () => {
    const { yes, ...options } = sub.opts<Record<string, unknown>>();
    const raw = access === "write" ? options : sub.opts<Record<string, unknown>>();
    const values = Object.fromEntries(positional.map((key, index) => [key, sub.args[index]]));
    const { args, run } = command.prepare({ ...raw, ...values });
    if (access === "write" && yes !== true) {
      emit({ dryRun: true, command: `${parent.name()} ${name}`, args });
      return;
    }
    emit((await run()) ?? null);
  });
}

/** 运行 CLI 并返回退出码。数据以 JSON 写 stdout，错误以 JSON 写 stderr。 */
export async function runCli(
  argv: string[],
  registry: Registry,
  { out, err }: Output = processOutput,
): Promise<number> {
  const emit: Emit = (value) => out(`${JSON.stringify(value)}\n`);

  const program = new Command("sitecli")
    .description(pkg.description)
    .version(pkg.version)
    .exitOverride()
    .configureOutput({ writeOut: out, writeErr: out, outputError: () => {} });

  program
    .command("list")
    .description("列出所有网站，以及是否在配置里启用")
    .action(async () => {
      const enabled = await readEnabledSites();
      const sites = Object.entries(registry);
      emit(
        sites.map(([name, { description }]) => ({ name, description, enabled: enabled.has(name) })),
      );
    });

  try {
    const enabled = await readEnabledSites();
    for (const [name, entry] of Object.entries(registry)) {
      if (!enabled.has(name)) {
        if (argv[0] === name) throw await siteDisabledError(name);
        continue;
      }
      const siteCommand = program.command(name).description(entry.description);
      if (argv[0] !== name) continue;

      const site = await entry.load();
      for (const [groupName, { description, commands }] of Object.entries(site.groups)) {
        const group = siteCommand.command(groupName).description(description);
        for (const [commandName, command] of Object.entries(commands)) {
          addCommand(group, commandName, command, emit);
        }
      }
      if (site.auth) addAuth(siteCommand, site.auth, emit);
    }

    await program.parseAsync(argv, { from: "user" });
    return 0;
  } catch (error) {
    if (error instanceof CommanderError) {
      // commander.help 表示缺少子命令，此时帮助已经输出。
      if (error.exitCode === 0 || error.code === "commander.help") return 0;
    }
    const { code, message, hint } = toCliError(error);
    err(`${JSON.stringify({ error: { code, message, hint } })}\n`);
    return EXIT_CODES[code];
  }
}
