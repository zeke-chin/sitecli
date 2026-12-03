# develop：应用和日志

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
