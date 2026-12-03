# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`sitecli` 把常用网站操作整理成方便 agent 使用的 CLI。agent-browser 只在开发期用来抓包；**运行时只发 HTTP，不依赖浏览器**。用法示例、登录配置和退出码表见 `README.md`。

## 命令

```bash
bun run dev develop app search xxx              # 直接运行源码
bun run check                                   # 格式 + lint + 类型 + 测试
bun run fmt                                     # oxfmt 格式化
bun test tests/log-query.test.ts -t "跨页"      # 单个文件 / 单个用例
bun run build                                   # 编译单文件到 dist/sitecli，改完源码要重新编译
```

## 架构

命令固定为 `sitecli <网站> <资源> <动作>`，`auth login|status|logout` 由框架为声明了 `auth` 的网站自动添加。

- **命令定义**：`defineCommand`（`src/core/define.ts`）里的 zod schema 是唯一来源，`src/core/options.ts` 据此生成选项和帮助，必填与取值校验也由 zod 完成。参数只支持字符串、数字、布尔、枚举和字符串数组；`positional` 只支持字符串。
- **路由**：`src/core/cli.ts` 只加载 `argv[0]` 对应的网站。`runCli` 接收注册表和输出函数并返回退出码，测试直接调用它。
- **登录**：`src/auth/` 放多个网站共用的登录方式。`CasAuth` 在没有登录态时自动登录，顺序是免密续期 → 账号密码。登录失效的识别和重试由各网站的 client 负责（见 `sites/develop/client.ts` 的 `post`）。
- **存储**：`src/core/store.ts` 管理 `~/.config/sitecli/` 下的 `config.toml` 和 `sessions/`，可用 `SITECLI_HOME` 覆盖。
- **网站**：`sites/<网站>/site.ts` 按资源分组注册命令，`NOTES.md` 记录抓包得到的接口事实，改接口相关代码前先看，有新发现要同步更新。

## 必须保持的约定

- **输出**：成功时 stdout 只有一个 JSON；失败时 stdout 为空，stderr 输出 `{"error":{code,message,hint}}`。缺少子命令时显示帮助，退出码 0。不要在命令里直接打印，也不要交互式等待输入。
- **错误**：用 `CliError` 抛出，`src/core/errors.ts` 里已有的错误码和退出码不要改。
- **不要把失败当成空结果**：平台出错时也可能返回 HTTP 200，甚至 `code: 0` 加 `data: null`。响应必须用 zod 校验，结构不符报 `SITE_CHANGED`。
- **写操作**：声明 `access: "write"`，框架会默认只预览，加 `--yes` 才执行。
- **网站隔离**：网站之间不能互相引用，公共逻辑放 `src/`，用 `@/` 引入。oxlint 规则只按网站目录下一层子目录设计，更深的目录会误报，所以命令文件平铺在 `commands/` 下（如 `app-search.ts`）。
- **凭证**：请求统一走 `src/core/http.ts` 的 `send`，它只允许访问声明过的 origin。错误信息不能带完整 URL（可能含 ticket）或配置文件内容。
- **防锁号**：密码被拒后会记录摘要，自动登录不再重试，不要绕过。

## 用 agent-browser 抓包

新增网站、增加操作或接口变化（`SITE_CHANGED`）时，用 agent-browser 重新抓包，不要凭猜测写接口。用法以 `agent-browser skills get core` 和 `agent-browser skills get derive-client` 为准。

```bash
mkdir -p captures && chmod 700 captures          # 已忽略，不入库
export AGENT_BROWSER_SESSION=sitecli-<网站>       # 独立会话，每次调用 Bash 都要重新设置
agent-browser --headed open                      # 先开空白页
agent-browser network har start                  # 再开始录制，才能录到登录跳转
agent-browser open <网址>
# 由用户在窗口里登录和操作，完成后：
agent-browser network har stop "$PWD/captures/<网站>.har"
agent-browser state save "$PWD/captures/state.json"   # 导出 cookie，用于纯 HTTP 验证
agent-browser close                              # 分析完再关
```

- **分工**：登录和操作由用户完成，密码只在浏览器里输入。请用户每个操作换不同参数做两遍，有翻页和环境切换也各做一次，只做查询，做完别关浏览器。
- **分析**：用 `jq` 从 HAR 里挑 JSON 接口，忽略埋点和静态资源。页面没点到的参数和枚举去前端 JS 里找；过大的 JS 不会存进 HAR，需要从 CDN 单独下载。
- **HAR 里看不到 cookie**：实测请求和响应的 cookie 都被去掉了，要从 `state.json` 看；`cookies get` 只列出当前页面相关的 cookie，会漏掉认证中心的。
- **脱敏**：HAR 的登录请求体含明文密码，录完先抹掉。输出时只打印字段名和长度，不打印密码、cookie、ticket。
- **清理**：实现并验证完后删除整个 `captures/`，接口结论写进该网站的 `NOTES.md`。

## 新增网站

1. 按上一节抓包，理清登录链路和业务接口。
2. 脱离浏览器用纯 HTTP 验证，逐个去掉 header 和 cookie 找出必需项，并确认登录失效和参数错误时的真实响应。
3. 实现 `sites/<网站>/`，在 `sites/index.ts` 注册，网站名不能用 `list`、`help`。

改动登录或接口后，除了模拟测试，还要对真实平台验证，包括**未登录、已登录时再次登录、登录态失效**几种状态；只调用查询类接口。
