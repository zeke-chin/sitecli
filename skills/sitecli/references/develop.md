# develop：应用、日志、流水线和发布

## 常用流程

```bash
sitecli develop app search <关键词>                                        # 找 appId
sitecli develop logs search --app <appId> --env ol --since 1h --level ERROR
sitecli develop logs search --app <appId> --trace-id <traceId> --since 1d   # 按链路追
sitecli develop logs search --app <appId> --since 1d --limit 5000 --output logs.jsonl
sitecli develop logs fields --app <appId>                                   # 不知道能按什么过滤时
```

## 注意

- 默认只搜「我的」应用，搜不到先加 `--all`，再判断应用不存在。
- 默认只查最近 30 分钟。查不到时先放大 `--since`，再换环境，最后才说没有日志。
- `--query` 按完整短语匹配，词序和空格都算；要组合条件用 `--lucene` 或重复 `--filter`。
- 结果里有采样提示时，部分日志被平台丢弃了，**查不到不代表没发生**，要在结论里说明。
- 默认会截断长文本，看完整堆栈加 `--full`，最好同时用 `--output` 写文件。
- 应用有多个集群时要填 `--cluster`，报错的 `hint` 会提示。

## 流水线和发布

```bash
sitecli develop pipeline history --app <appId> --status failed   # 找失败的执行
sitecli develop pipeline get <编号或报告页网址>                    # 每个阶段的状态
sitecli develop pipeline logs <编号>                              # 自动取失败阶段的日志
sitecli develop deploy history --app <appId> --env ol             # 什么时候发布过什么
```

- 构建成功不等于发布成功，看各阶段状态，不要只看整体。
- 日志 `available` 为 false 表示平台没有返回日志（较早的执行可能这样），不能说成「没有报错」。
- 线上出现报错时，对照 `deploy history` 的时间，判断是不是某次发布引起的。只是时间接近时要说明是推断。
- 流水线和发布的状态码是两套编号，以返回的 `statusText` 为准。
- 不能触发、取消、回滚。用户需要时，请他们在平台上操作。
