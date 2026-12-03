# develop 流水线和发布接口

2026-12-03 从 `yi-cicd` 子应用的 JS 里读出接口和参数，再用只读请求实测，没有抓包。子应用地址在首页 HTML 里。完整前缀是 `/proxy/gateway/dev-console/cicd/api`（代码里的 `CICD` 不含 `/proxy/gateway`，由 `client.ts` 补上）。

- `pipeline/getPipelineTemplateList`（POST）：`appId`、`current`、`size`，流水线列表和最近一次执行。
- `pipeline/getExecutionHistory`（POST）：必须带 `appId`，可选 `templateId`、`status`、`startTime`、`endTime`（毫秒）。记录的状态字段叫 `success`。
- `pipeline/getPipelineJobDetails`（GET）：`id` 可以是报告编号，也可以是发布记录的 `pipelineJobId`（40 位字符串）。任务状态在 `imageBuilder`、`containerRelease` 等子对象里。
- `pipeline/getLogPipeline`（POST）：`jobId`、`nodeId`（任务的 `taskNodeID`），按任务返回日志。
- `app/deploy/get/historyPage`（POST）：`appId`、`env`、`clusterName`、`status`、`publishType`、`userName`。写成 `publishStatus` 会被静默忽略。
- 流水线状态：0 成功、1 失败、2 执行中、3 队列中、4 队列已满、5 已取消；2 和 4 没有真实数据验证。报告页有一处把 4 写成「已取消」，与列表页不一致，以列表页为准。
- 发布状态是另一套：`app/deploy/get/deploy/status` 返回 1 审批中到 9 已回退。

## 容易误判的地方

- 报告不存在：`code: 0`，各字段都是 null。
- 应用不存在：执行记录、发布记录、流水线列表都返回空列表，要用 `queryAppPage` 区分；它搜不到时 `total` 和 `records` 都是 null。
- 没有日志时返回「无日志信息......」。2026 年 2 月和 5 月的两条执行是这样，11 月的有日志，可能有保留期，没有确认。
- **GET 不代表只读**：`pipeline/pipelineDel`、`pipelineClone`、`cancelPipelineJob` 都是 GET，不要靠试来探测接口。

## 验证样本

改这部分代码后，用下面的真实数据回归（只读）。应用是 `alg-multi-agent-for-saas`，样本可能随时间被平台清理。

| 样本                        | 预期                                                       |
| --------------------------- | ---------------------------------------------------------- |
| `pipeline get 842040`       | 成功，有构建和发布两个阶段；`pipeline logs` 默认取「发布」 |
| `pipeline get 725786`       | 失败：镜像构建成功，发布失败                               |
| `pipeline get 758833`       | 已取消                                                     |
| `pipeline history --status` | 2026-12-03 时 success 1116、failed 29、canceled 54，其余 0 |
| `deploy history`            | 2026-12-03 时 QA 1124、线上 289                            |

`pipeline logs` 不填 `--stage` 时由 `pickStage` 自动选阶段，优先失败的。

## 没有验证

- 执行中（2）、队列已满（4）的真实数据。
- 一个阶段有多个任务的真实数据；非 Python 类型的任务。
- 日志保留期。
- `deploy history --status` 只测过 failed、success、canceled、rolled-back。
- `pipeline get abc` 这类乱填的编号会报 `UPSTREAM`，是平台原文，没有特殊处理。
