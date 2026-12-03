# 设计决定

记录「为什么这样做」。要推翻某一条时，先看原因是否还成立，改完同步更新这里。

## 运行时只发 HTTP

agent-browser 只用于开发期抓包。运行时依赖浏览器会慢、重，也难分发。遇到滑块或设备指纹这类登录，不硬破解，考虑让用户从浏览器导入 cookie（还没实现）。

没有用 agent-browser 自带的 `flow`：它不保存 token，遇到 401 就停，也不适合写翻页、去重、字段裁剪这类逻辑。

## TypeScript + Bun

- 前端的签名和加密算法可以直接移植，用 Python 或 Go 要重写。
- `bun build --compile` 产出单文件，使用者不用装环境。体积约 60 MB，几乎全是 Bun 运行时，我们的代码加依赖约 0.5 MB，启动约 0.01 秒，所以接受这个体积。

## 命令是「网站 资源 动作」

同一平台会不断增加能力，按资源分组后，`app`、`logs` 可以各自扩展。`auth` 放在网站下面而不是顶层，这样 `sitecli <网站> --help` 就能发现它。

## 数据写 stdout，错误写 stderr

最初成功和失败都以 `{ok, data, error}` 写 stdout。接 `| jq '.data.logs[]'` 时，失败会变成 `Cannot iterate over null`，盖住真正的原因，所以改成现在这样。

## 账号密码明文放 config.toml

由使用者决定，没有用 macOS 钥匙串。文件权限自动设为 600。登录态约 24 小时过期，存了密码才能自动登录。没有后台进程，只在调用时按需续期。

## 站点和账号在配置里显式声明

- 没写 `[sites.<网站>]` 就不启用，避免 agent 看到用不上的站点。
- `auth` 必填。现在三个站点用同一套账号，但这是配置决定的，不是代码里默认共用；以后某个站点换账号只改配置。
- 登录态按账号名分开存，声明不同账号的站点不会串。账号名只是引用，登录方式仍由各站点的代码决定。

## 声明同一账号的 CAS 站点共用登录态

`develop` 和 `apollo` 都声明 `weimob-cas` 时，共用 `sessions/weimob-cas.json`，登录一个，另一个可以免密登录。保存时先重新读文件再合并自己的 cookie，避免互相覆盖。

## skill 和 CLI 放在同一个仓库

- `skills/sitecli/` 跟着 CLI 一起改。参数和字段不写进 skill，由 `--help` 提供，避免 CLI 一改 skill 就过期。
- 暂不建 `scripts/`。CLI 本身就是脚本；以后有 CLI 不适合做的多步流程，再放 `skills/sitecli/scripts/<网站>/`。
- 链路分析仍归 `agent-trace`，这里只负责下载，不重复写。

## skill 编译进二进制

- 单独分发二进制时 skill 跟着走，版本不会错开。源文件仍只有 `skills/sitecli/` 一份。
- `--skill` 直接输出 `SKILL.md` 而不是用法：agent 少跑一次，用法在 `--help` 里。references 用 `show` 按需读，不拼成一篇，避免占上下文。
- 顶层帮助开头提示「已有 skill 则跳过」，没有的去看末尾的 Skill 部分。做法来自 herdr，但不要求必须先运行 `--skill`，只读还是安装由 agent 选择。
- `show`、`export` 的叫法参考 Skillflag，但没有完全照它的规范：只有一个 skill，不做 `list`；`show` 的参数是文件路径；tar 的修改时间是当前时间，每次导出的摘要不同。
- `export` 只输出 tar，不写死任何 agent 的安装路径，由使用者决定解压到哪里。

## trace-dl 移植为 agent-platform trace download

- 用「资源 动作」的形式，以后可以并列加 `trace search`。
- 下载文件的结构和字段名与 `trace-dl` 完全一致，`agent-trace` skill 里的 jq 可以照用，不要改名。
- 登录走平台自己的 `/v1/auth/login` 换 JWT，账号和 `weimob-cas` 相同，登录态单独存。
- JSON 用 `parseJsonExact` 解析，trace 里有超过 JS 安全范围的长整数。

## CLI 只提供原子操作

- CLI 只做增删改查、提交发布这类原子操作。对比、上线前检查、报告由 agent 按当时的需求现写脚本，共用的经验写进 skill。判断规则会变，写死在 CLI 里每次都要改代码。
- 因此去掉了 Apollo 的 `config diff`，`apollo-ol-check` 也没有搬过来。
- Apollo 配置不打码、不截断：脚本要在本地比较原始值，打码后两个不同的密码会被当成一致。代价是输出可能含密码，由 skill 提醒用 `--output` 写文件。

## 写操作统一用 --yes

- 写命令实现 `plan`，返回计划和 `execute`。不加 `--yes` 只输出计划，加了执行同一份计划，不再另加确认参数。
- 写请求失败又无法确定结果时（超时、5xx、响应结构不符），框架统一提示先核对、不要直接重试。
- Apollo 发布也只靠 `--yes`。别人的草稿列在计划里，重复提交没有接口能识别，靠 skill 提醒。

## 日志查询

- `--query` 按完整短语匹配，网页上不加引号是分词匹配，所以结果可能比网页少。对 agent 来说，准确比召回更重要；要更灵活用 `--lucene`。
- 集群名通过接口查询，不写死。这样还能区分「应用不存在」和「没有日志」。
- 默认 50 条、只含关键字段、截断长文本，避免撑爆 agent 的上下文。量大时用 `--output`，只返回统计和路径。

## 结果过大时报错，不截断

查询结果超过 5 万字符时框架直接报错。截断会让 agent 误以为拿全了，只靠 skill 提醒又容易被忘。代价是 `> 文件` 也会被拦，要改用 `--output`。写操作和 `trace download` 不拦（`allowLarge`）：已经写入或下载完，报错会误导。

保留 `--page`，没有改成只加大 `--limit`：后者会让看过的内容再进一次上下文。分组和翻页的判断标准见 `docs/cli-design.md`。

## 网站文档放在 docs/sites

接口事实原来写在 `sites/<网站>/NOTES.md`，现在统一放 `docs/sites/<网站>/`，内容多时可以按资源拆文件。只保留这一份，代码目录里不再放文档。

## 还没做

各网站的待办在 `docs/sites/<网站>/README.md`，这里只记需要解释原因的。

- 目前没有。
