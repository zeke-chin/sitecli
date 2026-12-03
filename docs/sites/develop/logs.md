# develop 日志接口

接口是 `/proxy/gateway/galaxy/apiService/logcenter/portal/{search,fields,suggestions,protectRecord}`。

必须带 `wdp-envId`（QA 2，线上 4）和 `wdp-cluster`。页面还会带 `custom-iam-env`，实测可省略。

## search

- `content` 是 ES bool 查询，页面用 Kibana 的 KQL 转换而来。
- `filterList[].type`：1 属于，2 不属于，3 存在，4 不存在（4 未实测）；`logicType`：1 OR，2 AND。
- 每次最多 500 条，`size` 无效，时间范围是闭区间。
- 应用不存在或缺集群 header 时返回 `code: 0`、`data: null`，不能当成没有日志。
- `protectRecord` 返回采样限流提示，被采样的日志查不到。

- `interval` 只影响直方图，可选 `5s 10s 30s 1m 10m 30m 1h 1d 1M 1y`。
- 可过滤字段有 34 个，用 `logs fields` 查看。
