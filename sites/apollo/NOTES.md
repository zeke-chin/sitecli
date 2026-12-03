# Apollo 配置中心接口笔记

2026-12-03 实测读取接口。更完整的说明（含写草稿、发布）在原项目 `/Users/zeke/workspace/wm_work/apollo/docs/portal-api.md`。

版本是 weimob 定制的 1.6.7，官方 `apollo-cli` 和 OpenAPI 在这里用不上。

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
