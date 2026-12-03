# sitecli

把常用网站操作整理成方便 agent 使用的 CLI。开发期用 agent-browser 抓包理清接口，运行时只发 HTTP，不依赖浏览器。

```bash
sitecli list                      # 有哪些网站
sitecli <网站> --help             # 该网站有哪些资源
sitecli <网站> <资源> <动作> [选项]
```

## Skill

skill 编译在二进制里，版本和 CLI 一致。顶层 `--help` 会告诉 agent 怎么读和安装。

```bash
sitecli --skill                                         # 输出 SKILL.md
sitecli --skill show references/apollo.md               # 输出其他文件
sitecli --skill export | tar xf - -C <skills 目录>      # 安装，目录由所用的 agent 决定
```

在本仓库开发时，把 agent 的 skills 目录下的 `sitecli` 软链接到本仓库的 `skills/sitecli/` 即可，不要再 export 到那里，会覆盖仓库里的文件。

## 配置

配置文件是 `~/.config/sitecli/config.toml`（密码明文保存，权限自动设为 600）。首次使用会按 `example.config.toml` 生成模板，填上账号密码即可。

```toml
[auth.weimob-cas] # 账号，可以有多套
username = ""
password = ""

[sites.develop] # 写了才启用，enabled = false 可临时关闭
auth = "weimob-cas" # 必填，声明用哪套账号
```

`sitecli list` 显示全部站点和是否启用；没启用的站点不出现在 `--help` 里。

## 登录

平时不用手动登录：登录态失效时先免密续期，不行再用账号密码登录，然后重试原请求。密码被拒后不再自动尝试，修改配置后恢复。

```bash
sitecli develop auth status   # 查看本地登录态
sitecli develop auth login    # 强制重新登录
sitecli develop auth logout   # 清除登录态（声明同一账号的 develop 和 apollo 共用）
```

## 示例

```bash
sitecli develop app search cli-gateway                     # 模糊搜索，默认只搜我的，--all 搜全部
sitecli develop logs search --app aisales-cli-gateway --env qa --since 2h --query Provider
sitecli develop logs search --app aisales-cli-gateway --level ERROR | jq -r '.logs[].message'
sitecli develop logs search --app aisales-cli-gateway --limit 5000 --output logs.jsonl
sitecli develop logs fields --app aisales-cli-gateway --values-of level

sitecli develop app pods --app aisales-cli-gateway                # Pod 状态、重启次数、上次退出原因
sitecli develop app events --app aisales-cli-gateway --type Warning
sitecli develop app changes --app aisales-cli-gateway --since 2d  # 谁改了什么

sitecli develop ticket list                                       # 待我处理的工单
sitecli develop ticket get 673140
sitecli develop ticket approve 673140                             # 只预览，加 --yes 才审批

sitecli develop pipeline history --app aisales-cli-gateway --status failed
sitecli develop pipeline get 842040                          # 也可以直接贴报告页网址
sitecli develop pipeline logs 842040 --stage 镜像构建         # 不填 --stage 则自动选失败的阶段
sitecli develop deploy history --app aisales-cli-gateway --env ol

sitecli apollo namespace list --app aisales-cli-gateway --env ol           # 有哪些命名空间、各有多大
sitecli apollo config get --app aisales-cli-gateway --env ol --key redis   # 完整原始值，可能含密码
sitecli apollo config history --app aisales-cli-gateway --env ol --since 7d
sitecli apollo config set --app aisales-cli-gateway --namespace application --key k --value v   # 只预览，加 --yes 才写草稿
sitecli apollo release create --app aisales-cli-gateway --namespace application                 # 只预览，加 --yes 才提交审批

sitecli agent-platform trace download <session_id>                 # 不填 --env 则先查 QA 再查线上
sitecli agent-platform trace download --trace <trace_id> --env ol --since 7d
```

## 开发

```bash
bun install
bun run dev list     # 直接运行
bun run check        # 格式、lint、类型、测试
bun run fmt          # 格式化
bun run build        # 编译到 dist/sitecli
bun run install:bin  # 编译并安装到 ~/.local/bin/sitecli
```

## 结构

- `src/core/`：命令路由、参数、输出、错误、HTTP、配置和登录态存储
- `src/auth/`：多个网站共用的登录方式
- `sites/<网站>/`：每个网站的实现，在 `sites/index.ts` 注册
- `skills/sitecli/`：给 agent 用的 skill，`SKILL.md` 是路由和全局约定，`references/` 是各网站注意事项
- `captures/`：抓包产物，含有效凭证，不入库，用完即删

网站之间不能互相引用（oxlint 会检查），公共逻辑放 `src/`，用 `@/` 引入。

## 输出约定

- 成功：数据以一个 JSON 写到 stdout，可以直接接 `| jq` 或 `> file`（`--help`、`--version` 和 `--skill` 是文本，`--skill export` 是 tar）。
- 失败：stdout 为空，stderr 输出 `{"error":{"code","message","hint"}}`，退出码见下表。
- 查询结果超过 5 万字符时报 `USAGE`，不输出也不截断，按 `hint` 缩小范围或用 `--output`。
- 能翻页的命令统一用 `--page` 和 `--limit`，返回 `total`、`page`、`returned`、`hasMore`。
- 写操作统一返回 `{dryRun, executed, plan}`：不加 `--yes` 只查询并给出 `plan`，加了才执行，多返回 `result`。

| 退出码 | 错误码          | 含义               |
| ------ | --------------- | ------------------ |
| 1      | `INTERNAL`      | 内部错误           |
| 2      | `USAGE`         | 参数或用法错误     |
| 3      | `AUTH_REQUIRED` | 需要重新登录       |
| 4      | `SITE_CHANGED`  | 接口结构变化       |
| 5      | `RATE_LIMITED`  | 被限流             |
| 6      | `UPSTREAM`      | 网站返回的其他错误 |
