# agent-platform：Agent 平台

2026-12-03 从 `trace-dl` 源码（`/Users/zeke/workspace/wm_work/agent-platform-portal-tools`）移植并实测。

## 已实现

| 命令             | 代码（`sites/agent-platform/`）                                           |
| ---------------- | ------------------------------------------------------------------------- |
| `trace download` | `commands/trace-download.ts`，`last_llm_call.json` 由 `last-call.ts` 生成 |

`client.ts` 负责登录和请求。下载文件的字段名要和 `trace-dl` 一致，`agent-trace` skill 依赖它，不要改名。命令的特殊流程写在 `--help` 的说明里。

## 登录

- `POST /v1/auth/login`，JSON `{username, password}`，后端代理统一认证，返回 `{token}`（JWT）。实测 QA 有效期约 7 天，线上约 12 小时。
- 业务请求带 `Authorization: Bearer <token>` 和 `X-Tenant-Id`。token 失效返回 401。
- QA 和线上地址不同，token 不通用。
- 登录被拒绝时的真实响应没有测过（避免锁号），目前把 4xx 都当成拒绝。

## 接口

- `GET /v1/tenant/observability/traces`：参数 `session_id`、`time_range`、`page`、`page_size`（最多 100）、`agent_id`，返回 `{items, has_more}`。不带 `session_id` 时列出租户下的 trace，可用来做 `trace search`。列表项没有 agent_id。
- `GET /v1/tenant/observability/traces/{trace_id}/spans`：参数 `time_range`，返回全部 span。

## 容易误判的地方

- `time_range` 只支持 `1h 24h 7d 30d`，其他值会被静默当成 24h。
- **线上 30d 的列表查询不可靠**：同一个 session，7d 能查到，30d 时而返回空、时而 500。旧 `trace-dl` 也出现过 500。
- QA 上 7 天前的 session 已查不到，可能是保留期限制。
- session 或 trace 不存在时返回空列表，不报错。
- 不是租户成员时返回 403 `not a member of this tenant`。

## 还没做

- `trace search`：用不带 `session_id` 的列表接口。
- `agent-trace` skill 还在用 `trace-dl`，没有切到 `sitecli`。
- 部分 trace 下载失败时退出码仍为 0，是否改成非 0 待用户决定。
