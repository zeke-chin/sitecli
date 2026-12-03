# 网站开发文档

每个网站一个目录，给继续开发的人和 agent 看。使用方法在 `skills/sitecli/references/`，参数以 `--help` 为准，这里不重复。

- [develop](develop/README.md)：微盟开发平台
- [apollo](apollo/README.md)：Apollo 配置中心
- [agent-platform](agent-platform/README.md)：Agent 平台

`README.md` 写这些内容，没有的可以省略：

1. 已实现的命令和代码位置
2. 登录链路
3. 接口事实：地址、参数、枚举，注明来源（抓包、前端 JS、旧工具）和日期
4. 容易误判的响应
5. 验证样本，以及没有验证的部分
6. 还没做的，包括见过但没实现的接口

某个资源的内容变多时，拆成同目录的 `<资源>.md`，在 `README.md` 里链接。

不写账号、密码、cookie、token，也不写真实的日志、trace 和配置值。
