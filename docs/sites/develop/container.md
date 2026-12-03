# develop 容器、事件和变更记录接口

2026-12-03 整理。接口和参数来自同事写的 `wm-cicd` skill（v1.0.2，Python 脚本，同样是抓包得来），只对下面「已实现」和「调通过」的做了真实只读请求核对。他的脚本加了 `workspace-uid`、`sso-uid` 等请求头，实测不需要。

## 已实现

容器接口前缀 `/container-manage/container/api`，都是 POST，只需要 `appId`、`env`、`clusterName`，不用传 `namespace`、`projectId`、`region`。

- `k8s/pod/getList`：一次返回全部，`size` 不生效。应用或集群不存在时 `records` 为 null，要先用 `resolveTarget` 确认。容器的 `currentStatus` 是当前状态，`status`、`startTime` 是上一次退出的那次运行。容器没在运行时，Pod 的 `lastRestartTime` 会变成 Pod 创建时间，不要用。时间是不带时区的北京时间。
- `k8s/event/getList`：`startTime`、`endTime`（毫秒）、`page`、`pageSize`（200 仍生效）、`kind`、`type`（Normal、Warning，服务端过滤）。从新到旧。应用不存在时报 Namespace 必填。有 30 天内的数据，保留期没有确认。
- `/change-center/default/modify/data/search`（不带容器前缀）：`auditResourceId` 是应用 ID，`startTime`、`endTime`、`page`、`pageSize`。从新到旧，所有环境在一起，时间是 UTC。应用不存在时返回空列表。
  - `externalData` 是 JSON 字符串：执行类事件是 `data`，页面操作是 `request`、`response`。终端登录的 `response.data` 是令牌，不能输出。
  - 流水线发布的 `data.id`、走审批发布的 `data.recordId` 都等于发布记录的 `publishId`。后者没有镜像和分支。
  - `clue.env` 的写法是 `qa`、`pl`、`online`。

## 调通过，还没做成命令

- `k8s/workload/getList`：副本数、CPU 和内存的申请与上限、使用率、HPA、健康检查探针、环境变量。
- `/astrolabe/{qaService,prodService}/apm/tracing/getServiceList`：接了 APM 的服务，请求头 `apm-web-env` 分别是 1、2。QA 2097 个、线上 2307 个。`alg-multi-agent-for-saas` 没接。

## 没有核对

来自同事的脚本，实现前要先验证：

- 调用链：同前缀的 `getSpan`、`hitTrace`、`getTrace`、`getTraceDetailV2`。
- 容器：`k8s/ingress/getList`、`k8s/hpa/getList`、`k8s/yaml/dump`。
- 静态配置：`dev-console/cicd/api/app/queryAppConfigScript`、`configScriptHistoryPage`。
- MySQL 查询：`/mysql/apiService/component/mysql/query/*`，要带组件路由请求头，线上要先申请查询权限。
- 他用 GET `pipeline/pipelineClone` 读取流水线定义，我们在 [cicd.md](cicd.md) 把它列为会改数据的接口，两边说法不一致，没确认前不要调用。

## 验证样本

2026-12-03，应用 `alg-multi-agent-for-saas`：QA 2 个 Pod，都重启过；线上 4 个 Pod，没重启过，7 天内没有事件；最近 30 天 7 条变更，其中 11-06 的线上发布只有 `deployId`。
