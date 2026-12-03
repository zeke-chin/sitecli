import { Command, CommanderError } from "commander";
import pkg from "../../package.json" with { type: "json" };
import type { Registry } from "./define.ts";
import { CliError, EXIT_CODES } from "./errors.ts";
import { toOptions } from "./options.ts";

/** 框架命令占用的名字，网站不能使用。 */
export const RESERVED_NAMES = ["list", "auth", "help"];

type Print = (text: string) => void;

function toCliError(error: unknown): CliError {
  if (error instanceof CliError) return error;
  if (error instanceof CommanderError) {
    const message = error.code === "commander.help" ? "缺少子命令" : error.message;
    return new CliError("USAGE", message, "加 --help 查看用法");
  }
  return new CliError("INTERNAL", error instanceof Error ? error.message : String(error));
}

/** 运行 CLI 并返回退出码。除 --help 和 --version 外，stdout 只输出一个 JSON。 */
export async function runCli(
  argv: string[],
  registry: Registry,
  print: Print = (text) => process.stdout.write(text),
): Promise<number> {
  const emit = (value: unknown) => print(`${JSON.stringify(value)}\n`);

  const program = new Command("sitecli")
    .description(pkg.description)
    .version(pkg.version)
    .exitOverride()
    .configureOutput({ writeOut: print, outputError: () => {} });

  program
    .command("list")
    .description("列出所有网站")
    .action(() => {
      const data = Object.entries(registry).map(([name, { description }]) => ({
        name,
        description,
      }));
      emit({ ok: true, data });
    });

  try {
    for (const [name, entry] of Object.entries(registry)) {
      const group = program.command(name).description(entry.description);
      if (argv[0] !== name) continue;

      const site = await entry.load();
      for (const [commandName, command] of Object.entries(site.commands)) {
        const sub = group.command(commandName).description(command.description);
        for (const option of toOptions(command.args)) sub.addOption(option);
        if (command.access === "write") sub.option("--yes", "确认执行；不加则只预览");

        sub.action(async (options: Record<string, unknown>) => {
          const { yes, ...raw } = options;
          const { args, run } = command.prepare(command.access === "write" ? raw : options);
          if (command.access === "write" && yes !== true) {
            emit({ ok: true, dryRun: true, data: { command: `${name} ${commandName}`, args } });
            return;
          }
          emit({ ok: true, data: (await run()) ?? null });
        });
      }
    }

    await program.parseAsync(argv, { from: "user" });
    return 0;
  } catch (error) {
    if (error instanceof CommanderError && error.exitCode === 0) return 0;
    const { code, message, hint } = toCliError(error);
    emit({ ok: false, error: { code, message, hint } });
    return EXIT_CODES[code];
  }
}
