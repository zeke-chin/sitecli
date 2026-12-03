import main from "../../skills/sitecli/SKILL.md" with { type: "text" };
import agentPlatform from "../../skills/sitecli/references/agent-platform.md" with { type: "text" };
import apollo from "../../skills/sitecli/references/apollo.md" with { type: "text" };
import develop from "../../skills/sitecli/references/develop.md" with { type: "text" };
import { CliError } from "./errors.ts";

const SKILL_NAME = "sitecli";

/** 编译时嵌入的 skill 文件，键是相对 skill 根目录的路径。新增文件要在这里登记，测试会检查。 */
export const SKILL_FILES: Record<string, string> = {
  "SKILL.md": main,
  "references/agent-platform.md": agentPlatform,
  "references/apollo.md": apollo,
  "references/develop.md": develop,
};

/** 放在顶层帮助的开头，提醒没有 skill 的 agent，只读还是安装由它选择。 */
export const SKILL_HINT =
  "上下文里已有 sitecli skill 则跳过；没有的话，可以直接读，也可以安装，见末尾的 Skill";

/** 放在顶层帮助的末尾。 */
export const SKILL_USAGE = `
Skill:
  sitecli --skill                                      直接读 SKILL.md
  sitecli --skill show references/<网站>.md            读 skill 里的其他文件
  sitecli --skill export | tar xf - -C <skills 目录>   安装到 agent 的 skills 目录`;

const READ_REFERENCES =
  "\n> 以上内容由 `sitecli --skill` 输出。文中的 `references/<网站>.md` 用 `sitecli --skill show references/<网站>.md` 读取。\n";

function usageError(message: string): CliError {
  return new CliError(
    "USAGE",
    message,
    "用法: sitecli --skill、sitecli --skill show <path>、sitecli --skill export",
  );
}

/** 处理 `--skill` 后面的参数，返回要写到 stdout 的文本。 */
export async function runSkill(args: string[]): Promise<string> {
  const [action, target, ...extra] = args;
  if (action === undefined) return `${main}${READ_REFERENCES}`;
  if (extra.length > 0) throw usageError("--skill 的参数过多");

  if (action === "show") {
    if (target === undefined) throw usageError("缺少 <path>");
    if (!Object.hasOwn(SKILL_FILES, target)) {
      throw new CliError(
        "USAGE",
        `skill 里没有 ${target}`,
        `可选: ${Object.keys(SKILL_FILES).join("、")}`,
      );
    }
    return SKILL_FILES[target] ?? "";
  }

  if (action === "export") {
    // 只有一个 skill，名字可以省略；接受它是为了兼容 Skillflag 的 `--skill export <id>`。
    if (target !== undefined && target !== SKILL_NAME) throw usageError(`没有 skill ${target}`);
    const entries = Object.entries(SKILL_FILES).map(([path, text]) => [
      `${SKILL_NAME}/${path}`,
      text,
    ]);
    const tar = await new Bun.Archive(Object.fromEntries(entries)).bytes();
    // 文件都是 UTF-8 文本，tar 头是 ASCII，转成字符串不会丢字节。
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(tar);
  }

  throw usageError(`不支持 --skill ${action}`);
}
