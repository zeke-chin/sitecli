# agent-platform：下载链路

## 常用流程

```bash
sitecli agent-platform trace download <session_id>             # 不填 --env：先查 QA 再查线上
sitecli agent-platform trace download --trace <trace_id> --env ol --since 7d
```

返回下载目录和文件路径。文件有几 MB，用 `jq` 取需要的部分，不要整个读。

## 分析

下载的文件和 `trace-dl` 格式相同。要分析 Agent 行为（为什么这样回答、有没有调工具、hook 返回了什么），按 `agent-trace` skill 里的 jq 查询来，这里不重复。

## 注意

- 默认只查最近 24 小时。查不到先加 `--since 7d`，不要直接认为 ID 写错了。
- **线上用 30d 不可靠**，会误报没有数据或返回 500，优先用 7d。确实更早的再试 30d，失败可重试。
- QA 上较早的 session 可能已经过期，查不到是正常的。
- `failed` 不为空说明有 trace 没下载成功，结论里要说明。
- 租户默认取配置，报「not a member of this tenant」时向用户确认租户，再用 `--tenant`。
