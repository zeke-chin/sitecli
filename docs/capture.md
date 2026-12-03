# 抓包分析手法

录制步骤见 `.rules.md`，这里是录完之后怎么分析。下面的 `$HAR` 指 `captures/<网站>.har`。

## 列出业务接口

```bash
jq -r '.log.entries[]
  | select(.request.url | startswith("http"))
  | select((.request.url | split("?")[0] | test("\\.(js|css|png|svg|woff2?|ttf|ico|gif|jpe?g|map)$")) | not)
  | "\(.request.method) \(.response.status) \(.request.url | split("?")[0])"' $HAR | sort | uniq -c
```

`startswith("http")` 不能省，否则会输出整段 base64 字体。

## 看登录链路（脱敏）

只看字段名和长度，不打印值：

```bash
jq -c '.log.entries[]
  | select(.request.url | test("login"))
  | {method: .request.method, url: (.request.url | split("?")[0]), status: .response.status,
     post: (.request.postData.text // "" | try (fromjson | map_values(tostring | length)) catch null)}' $HAR
```

密码字段的长度和实际输入一致，多半是明文提交；明显变长，说明前端做了加密，去登录页的 JS 里找算法。

## 找页面没点到的参数

1. 从 HAR 里导出 JS，`response.content.text` 就是源码；为空说明文件太大，用 `curl` 从 CDN 下载。
2. 按接口路径搜索，找到封装函数，再搜它的调用处，参数名都在那里。例如应用搜索的 `keyWord`，猜了四个名字都不对，最后是这样找到的。
3. 数字型参数去找枚举定义，搜索 `IS_ONE_OF` 这类常量名。

## 纯 HTTP 探测清单

用 `state.json` 里的 cookie 写临时脚本，放在 `captures/` 下，只调用查询类接口：

- 只带一个 cookie 能不能用？逐个去掉 header，哪些是必需的？
- 不带 cookie、带错误的 cookie 时返回什么？注意 HTTP 状态和 body 的**全部字段**。
- 对象不存在时返回什么？和「结果为空」能不能区分？
- 参数被忽略时不会报错，要看结果总数有没有变化。
- 每次最多返回多少条？怎么取后面的？边界会不会重复？
- 认证中心的 cookie 能不能免密换到新的登录态？

## 已经踩过的坑

- **登录失效的响应缺字段**：外层 schema 要求 `data` 存在，结果 `LOGIN_ERROR` 没被识别，自动续期没触发。
- **重复登录不下发新 cookie**：带着有效的旧 cookie 换 ticket 时，平台不再返回 `Set-Cookie`，曾被误判为登录失败。
- **模拟测试只能证明符合假设**：上面两个问题都是真实调用才发现的。
- **首次打开 http 内网地址**可能报 `ERR_BLOCKED_BY_CLIENT`，Chrome 先试 https 再退回 http，不影响录制。
