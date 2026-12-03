# develop：应用、日志、Pod、变更记录、流水线、发布和工单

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

## Pod、事件和变更

```bash
sitecli develop app pods --app <appId>                        # 起没起来、重启几次、上次为什么退出
sitecli develop app events --app <appId> --type Warning       # 调度、拉镜像、探针失败、反复重启
sitecli develop app changes --app <appId> --since 2d          # 谁改了什么，各环境在一起
```

- 服务突然不正常：先 `app changes` 看最近谁动过，再 `app pods` 看重启，然后 `app events` 看原因，最后从 `lastExit.started`（退出的那次运行何时启动）开始查 `logs search`。
- Pod 当前 `ready` 不代表没问题，`restarts` 在涨说明在反复重启，看 `lastExit`。
- 事件只说明平台做了什么，应用自己的报错在日志里。
- 变更记录里的 `deployId` 对应 `deploy history`。走审批的线上发布没有镜像和分支，要去那里查。
- `app changes --full` 可能含环境变量里的密码，不要贴进回复。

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

## 工单

```bash
sitecli develop ticket list                                   # 待我处理的；--tab done|issued 看处理过的、发起的
sitecli develop ticket get <工单号>                            # 内容、流程、当前等谁
sitecli develop ticket templates [关键词]                      # 能发起哪些
sitecli develop ticket form <类型>                             # 要填什么，远程选项用 ticket options 查
sitecli develop ticket create <类型> --set 字段=值 …            # 先预览
sitecli develop ticket approve|reject|execute|cancel|remind <工单号>
```

- 写命令都以用户本人的名义操作，会通知别人。先不加 `--yes` 预览，把工单内容给用户看，**用户对这一张明确同意后**才加 `--yes`。不要替用户判断「可以批」，一次同意也不能用于下一张。
- `approve` 是同意审批，`execute` 是审批通过后由发起人真正执行变更（如线上发布、重启），影响不同，要分别征得同意。
- 写命令报错时先用 `ticket get` 核对，不要直接重试。
