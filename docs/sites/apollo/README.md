# apollo：Apollo 配置中心

2026-12-03 实测读取接口。写接口来自原项目的实测记录（2026-11-20），删除接口来自 Portal 前端 JS。原项目的说明在 `/Users/zeke/workspace/wm_work/apollo/docs/portal-api.md`。

版本是 weimob 定制的 1.6.7，官方 `apollo-cli` 和 OpenAPI 在这里用不上。

## 已实现

| 命令                            | 代码（`sites/apollo/`）      |
| ------------------------------- | ---------------------------- |
| `config get/history/set/delete` | `commands/config-*.ts`       |
| `namespace list/create`         | `commands/namespace-*.ts`    |
| `release create`                | `commands/release-create.ts` |

`client.ts` 负责两套 Portal 的请求和登录，`changes.ts` 解析变更记录，`group.ts` 按命名空间分组。登录用 `src/auth/weimob-cas.ts`，链路见 [develop](../develop/README.md#登录)。

## 环境

| `--env` | 地址                                  | 路径里的 env |
| ------- | ------------------------------------- | ------------ |
| `qa`    | `http://apollo.qa.internal.hsmob.com` | `QA`         |
| `ol`    | `http://apollo.internal.hsmob.com`    | `ONLINE`     |

两套 Portal 互相独立，要分别登录，对比只能两边各拉一份。线上的 https 证书域名不匹配，用 http。

## 登录

- service 是 `{base}/login`，登录态是 cookie `JSESSIONID`，没有过期时间。
- 页面跳转到 `cas.internal.hsmob.com`，但 `cas.hsmob.com` 签发的 ticket 同样有效，所以和 `develop` 共用登录态。
- 登录失效时返回 302 跳到认证中心。

## 读取接口

- `GET /apps/{app}/envs/{env}/clusters/{cluster}/namespaces`：全部命名空间和配置项。`isModified` 表示有未发布的修改，`isDeleted` 表示已删除但没发布；key 为空的是空行或注释。
- `GET …/namespaces/{ns}/commits?page=0&size=50`：编辑记录，从新到旧；`changeSets` 是 JSON 字符串，只有这里能看到删除。
- 时间的时区写成 `+0800`，没有冒号。

## 容易误判的响应

- 应用不存在：namespaces 返回 403 `Access is denied`，和没有权限无法区分；`GET /apps/{app}` 返回 200 空 body。
- 集群不存在：400 `namespaces not exist`。
- 命名空间不存在：commits 返回 200 和 `[]`，要先用 namespaces 校验。

## 写接口

路径都在 `/apps/{app}/envs/{env}/clusters/{cluster}/namespaces/{ns}` 下，另有说明的除外。

- `POST …/item`：`{key, value, comment, lineNum: 0}`，新增草稿。
- `PUT …/item`：带 `id` 的完整原配置项，改其中的 `value` 和 `comment`。
- `DELETE …/items/{id}`：删除草稿，`id` 从 `GET …/namespaces/{ns}` 取。
- `POST /apps/{app}/appnamespaces?appendNamespacePrefix=false`：新建私有命名空间，各集群自动出现，不需要发布。
- `POST …/releases`：`{releaseTitle, releaseComment, isEmergencyPublish: false}`，返回 `workOrderId`。HTTP 200 只说明审批工单已提交；审批通过前仍是 `isModified: true`。会发布该命名空间全部未发布的修改，重复调用会多出工单，没有可用的审批状态接口。
- `GET /user`：`{userId}`，用来区分自己和别人的修改。

## 没有验证

- 全部写命令只验证过预览，没有用 `sitecli` 真实写入过。
- 已删除但没发布的 key 再次 `set`，按新增处理，没有实测。
