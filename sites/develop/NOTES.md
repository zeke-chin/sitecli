# 微盟开发平台接口笔记

2026-12-03 抓包整理，接口变化后据此重新核对。

## 登录

1. `GET https://cas.hsmob.com/cas/login/?service=…`：带认证中心的 `sessionid` 时直接 302 到带 ticket 的地址（免密续期）。
2. 否则 `POST` 同一地址，JSON `{username, password}`，成功返回 `{redirect}`（含 ticket），失败返回 HTTP 400 和 `{error, userMessage}`。
3. 访问带 ticket 的地址，得到 cookie `EGG_SESS_CEP`，有效期 24 小时。

带着仍有效的 `EGG_SESS_CEP` 访问第 3 步时，平台不会重新下发 cookie，所以要先清掉旧的。

认证中心的 `sessionid` 也约 24 小时过期。错误码 30011、30012 与密码有关（30012 时页面提示更新密码），30010、30020、30021、30030、30031 显示在账号框。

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

- `interval` 只影响直方图，可选 `5s 10s 30s 1m 10m 30m 1h 1d 1M 1y`。
- 可过滤字段有 34 个，用 `logs fields` 查看。

## 抓到但还没实现的接口

只在抓包或前端代码里见过，参数和响应没有核对，实现前要重新抓包。

- `/dev-console/cicd/api/` 下：
  - 应用：`app/queryAppDetail`、`app/queryMyAppListPage`、`app/filterMyAppPage`、`userHabit/getUserAppFavoriteList`（GET）
  - 项目和人员：`project/queryProjectPage`、`project/queryBaseProject`、`user/queryUserPage`（参数 `searchKey`）
  - 代码仓库：`code/repository/code`
  - K8s：`k8s/{pod,service,ingress,workload}/getList`
- `/galaxy/apiService/logcenter/portal/` 下：
  - `exception/groups`：异常分组
  - `searchConfig`（GET）：单次条数等限制，`resultSize` 500、`downloadSize` 10000。页面下载日志时给 `search` 加 `type: 1`，可能一次能取 10000 条，未验证
  - `searchList`（GET）、`save`、`delete`：已保存的查询，后两个是写操作
  - `component/*`：组件日志
- `queryAppPage` 还支持 `projectId`、`type`、`level`、`lang`、`filterSubject`、`filterRoleId`。
- 其他后端：`/wdp-workbench/alertService/api/v1/aggAlert/overview`（告警概览，GET）。
