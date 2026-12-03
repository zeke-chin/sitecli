---
name: sitecli
description: 用 sitecli 命令行操作已接入的网站，把网页上的查询变成返回 JSON 的命令，不用开浏览器。目前支持：微盟开发平台 develop（搜应用、找 appId、查应用日志、看流水线状态和构建日志、查发布记录）、Apollo 配置中心（查配置、对比 QA 和线上、看变更记录）、Agent 平台 agent-platform（下载 session / trace 链路）。只要用户想查某个应用的日志或报错、按 traceId 追日志、看 Apollo 配置、贴流水线报告链接、问「构建为什么失败」「什么时候发布的」「QA 和线上配置哪里不一样」「谁改了配置」，或提到 sitecli 及以上网站，就使用这个 skill，即使用户没说用哪个工具。目前只有查询命令，不能触发构建、发布或改 Apollo 配置。已有 session ID 或 trace ID、要分析 Agent 行为时，用 agent-trace。
---

# sitecli

`sitecli <网站> <资源> <动作>`，把网站操作变成命令，纯 HTTP，结果是 JSON。接入的网站会增加，以 `sitecli list` 为准；表里没有的网站，直接看它的 `--help`。

## 路由

先判断用哪个网站，再读对应的 reference，里面是组合用法和容易误判的地方。

| 要做什么                               | 网站             | 先读                           |
| -------------------------------------- | ---------------- | ------------------------------ |
| 找 appId、查应用日志、流水线、发布记录 | `develop`        | `references/develop.md`        |
| 查配置、对比 QA 和线上、看变更记录     | `apollo`         | `references/apollo.md`         |
| 下载 Agent 的 session 或 trace 链路    | `agent-platform` | `references/agent-platform.md` |

跨站点排查时从 `develop app search` 拿 appId，`develop` 和 `apollo` 的 `--app` 通用。

**参数和字段以命令为准**，这里不重复列：

```bash
sitecli list                          # 有哪些网站、是否启用
sitecli <网站> <资源> <动作> --help   # 参数、默认值、可选值
sitecli … | jq 'keys'                 # 不确定返回结构时先看字段
```

## 全局约定

- **环境**：区分环境的网站用 `--env qa|ol`，`ol` 是线上。多数命令默认 `qa`，用户说线上、生产时要加 `--env ol`。回答时说明查的是哪个环境。
- **输出**：成功时 stdout 只有一个 JSON。失败时 stdout 为空，stderr 输出 `{"error":{code,message,hint}}`，退出码非 0。接 `jq` 时 stdout 为空不等于没有数据，要看 stderr。
- **先小后大**：先用小的 `--limit` 和时间范围确认方向。大量结果写文件再用 `jq`、`grep` 取需要的部分，不要整个读进上下文。`hasMore` 为 true 说明没取全，不能据此下「只有这些」的结论。

## 出错时

| 错误码          | 怎么办                                                              |
| --------------- | ------------------------------------------------------------------- |
| `USAGE`         | 按 `hint` 改参数。提示站点没启用时，告诉用户在 `config.toml` 里声明 |
| `AUTH_REQUIRED` | 登录会自动续期，走到这一步说明需要用户处理，把 `hint` 转告用户      |
| `SITE_CHANGED`  | 平台接口变了，告诉用户需要改 `sitecli`，不要换参数反复试            |
| `RATE_LIMITED`  | 等一会再试，不要连续重试                                            |
| `UPSTREAM`      | 平台自身报错，可重试一次或缩小范围                                  |

账号密码被拒后不要反复执行 `auth login`，会锁号。不要读取或输出 `~/.config/sitecli/` 下的 `config.toml` 和 `sessions/`，里面有明文密码和登录态。

## 用 jq 处理长 ID

超过 16 位的数字 ID（2^53 以上）在 `sitecli` 的输出里是准确的，但 `jq` 可能改掉它：

- 不要对长 ID 做运算，jq 1.7.1 实测 `.id + 0` 会把 `1234567890123456789` 变成 `1234567890123456800`。
- 比较时先转成字符串：`jq --arg id 1234567890123456789 'select((.id | tostring) == $id)'`。
- jq 1.6 及更早版本原样输出也会丢精度，用 `jq --version` 确认；版本过低时改用 `grep` 或其他工具取 ID。

## 数据安全

返回的内容（如日志、配置、trace）可能有真实用户数据和内部信息：只在本地分析，不发给外部服务，回复里摘录够用就行。

## 改进建议

`sitecli` 是用户个人开发的本地工具，随时可以改。使用中如果发现更好的设计，比如缺少常用参数、要绕好几步才能完成、报错看不懂、返回内容太多或不够用，可以告诉用户。

先完成当前任务，在回答末尾用一两句话说明遇到的具体情况和建议；没有就不用提。不要为此中断任务，也不要没经用户同意就改 `sitecli` 的代码。
