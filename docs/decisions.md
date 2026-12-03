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

## trace-dl 移植为 agent-platform trace download

- 用「资源 动作」的形式，以后可以并列加 `trace search`。
- 下载文件的结构和字段名与 `trace-dl` 完全一致，`agent-trace` skill 里的 jq 可以照用，不要改名。
- 登录走平台自己的 `/v1/auth/login` 换 JWT，账号和 `weimob-cas` 相同，登录态单独存。
- JSON 用 `parseJsonExact` 解析，trace 里有超过 JS 安全范围的长整数。

## Apollo 敏感值默认打码

按 key 和值里的片段识别，是启发式的，不保证完全。对比用原始值，所以打码的配置也能看出是否不同。

## 日志查询

- `--query` 按完整短语匹配，网页上不加引号是分词匹配，所以结果可能比网页少。对 agent 来说，准确比召回更重要；要更灵活用 `--lucene`。
- 集群名通过接口查询，不写死。这样还能区分「应用不存在」和「没有日志」。
- 默认 50 条、只含关键字段、截断长文本，避免撑爆 agent 的上下文。量大时用 `--output`，只返回统计和路径。

## 还没做

- 使用 `sitecli` 的 skill。接管道时要提醒 agent 看 stderr 或加 `set -o pipefail`，否则退出码是 `jq` 的。
- `agent-platform` 的通用查询，如 `trace search`。列表接口不带 session_id 也能用，见它的 `NOTES.md`。
- `agent-trace` skill 还在用 `trace-dl`，没有切到 `sitecli`。
- Apollo 的写草稿和发布。发布会带上同一命名空间里别人的草稿，重复提交会多出工单，只靠 `--yes` 不够稳妥，暂时继续用原来的 Python 项目；上线前检查 `apollo-ol-check` 属于业务流程，也留在那边。
