# develop：微盟开发平台

2026-12-03 抓包整理，接口变化后据此重新核对。

- [logs.md](logs.md)：日志接口
- [cicd.md](cicd.md)：流水线和发布接口、状态码、验证样本
- [container.md](container.md)：Pod、k8s 事件、变更记录，以及还没实现的容器和调用链接口
- [ticket.md](ticket.md)：工单接口、节点规则、还没真实执行过的写操作

## 已实现

| 命令                             | 代码（`sites/develop/`）                                          |
| -------------------------------- | ----------------------------------------------------------------- |
| `app search`                     | `commands/app-search.ts`                                          |
| `logs search`、`logs fields`     | `commands/logs-*.ts`，过滤和翻页在 `log-query.ts`                 |
| `pipeline list/history/get/logs` | `commands/pipeline-*.ts`，公共部分在 `cicd.ts`                    |
| `deploy history`                 | `commands/deploy-history.ts`，公共部分在 `cicd.ts`                |
| `app pods/events`                | `commands/app-*.ts`，Pod 转换在 `container.ts`                    |
| `ticket *`                       | `commands/ticket-*.ts`，公共部分在 `tickets.ts`、`ticket-form.ts` |
| `app changes`                    | `commands/app-changes.ts`，转换在 `changes.ts`                    |

请求统一用 `client.ts` 的 `post` 和 `get`，登录失效的识别和重试都在里面。按时间查询的命令用 `range.ts`，需要集群的命令用 `resolveTarget`，环境编号用 `ENV_IDS`。

## 登录

1. `GET https://cas.hsmob.com/cas/login/?service=…`：带认证中心的 `sessionid` 时直接 302 到带 ticket 的地址（免密续期）。
2. 否则 `POST` 同一地址，JSON `{username, password}`，成功返回 `{redirect}`（含 ticket），失败返回 HTTP 400 和 `{error, userMessage}`。
3. 访问带 ticket 的地址，得到 cookie `EGG_SESS_CEP`，有效期 24 小时。

带着仍有效的 `EGG_SESS_CEP` 访问第 3 步时，平台不会重新下发 cookie，所以要先清掉旧的。

认证中心的 `sessionid` 也约 24 小时过期。错误码 30011、30012 与密码有关（30012 时页面提示更新密码），30010、30020、30021、30030、30031 显示在账号框。

登录失效时业务接口返回 HTTP 200，body 为 `{"code":"LOGIN_ERROR","message":…}`，没有 `data`。认证中心对部分域名强制扫码。

## 通用约定

- 前缀 `/proxy/gateway`，除注明 GET 的以外都是 POST JSON。
- `/dev-console/cicd/api/app/queryAppPage`：`keyWord`、`orAll`、`current`、`size`。实测 `size` 最小按 10 处理，10、20、50、100 都生效。搜不到或翻过最后一页时 `total` 和 `records` 都是 null。
- `/dev-console/cluster/api/k8s/cluster/get/init/list`：`appId`、`env`，返回集群名。
- 环境编号：QA 2，线上 4。
- **GET 不代表只读**，见 [cicd.md](cicd.md)。

## 还没做

- 触发构建、取消、发布、回滚。都是写操作，参数没有核对，要由用户在 QA 操作一遍抓包后再设计。
- 下面的查询接口。

### 抓到但还没实现的接口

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
