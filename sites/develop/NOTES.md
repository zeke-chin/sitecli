# 微盟开发平台接口笔记

2026-12-03 抓包整理，接口变化后据此重新核对。

## 登录

1. `GET https://cas.hsmob.com/cas/login/?service=…`：带认证中心的 `sessionid` 时直接 302 到带 ticket 的地址（免密续期）。
2. 否则 `POST` 同一地址，JSON `{username, password}`，成功返回 `{redirect}`（含 ticket），失败返回 HTTP 400 和 `{error, userMessage}`。
3. 访问带 ticket 的地址，得到 cookie `EGG_SESS_CEP`，有效期 24 小时。

登录失效时业务接口返回 HTTP 200，body 为 `{"code":"LOGIN_ERROR","message":…}`，没有 `data`。认证中心对部分域名强制扫码。

## 业务接口

前缀 `/proxy/gateway`，都是 POST JSON。

- `/dev-console/cicd/api/app/queryAppPage`：`keyWord`、`orAll`、`current`、`size`（`size` 实测不一定生效）。
- `/dev-console/cluster/api/k8s/cluster/get/init/list`：`appId`、`env`，返回集群名。
- `/galaxy/apiService/logcenter/portal/{search,fields,suggestions,protectRecord}`

日志接口必须带 `wdp-envId`（QA 2，线上 4）和 `wdp-cluster`。页面还会带 `custom-iam-env`，实测可省略。

## search

- `content` 是 ES bool 查询，页面用 Kibana 的 KQL 转换而来。
- `filterList[].type`：1 属于，2 不属于，3 存在，4 不存在（4 未实测）；`logicType`：1 OR，2 AND。
- 每次最多 500 条，`size` 无效，时间范围是闭区间。
- 应用不存在或缺集群 header 时返回 `code: 0`、`data: null`，不能当成没有日志。
- `protectRecord` 返回采样限流提示，被采样的日志查不到。
