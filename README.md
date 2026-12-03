# sitecli

把常用网站操作整理成方便 agent 使用的 CLI。开发期用 agent-browser 抓包理清接口，运行时只发 HTTP，不依赖浏览器。

```bash
sitecli list                      # 有哪些网站
sitecli <网站> --help             # 该网站有哪些操作
sitecli <网站> <操作> [选项]
```

## 开发

```bash
bun install
bun run dev list     # 直接运行
bun run check        # 格式、lint、类型、测试
bun run fmt          # 格式化
bun run build        # 编译到 dist/sitecli
```

## 结构

- `src/core/`：命令路由、参数、输出、错误
- `sites/<网站>/`：每个网站的实现，在 `sites/index.ts` 注册
- `captures/`：抓包产物，含有效凭证，不入库，用完即删

网站之间不能互相引用（oxlint 会检查），公共逻辑放 `src/`，用 `@/` 引入。

## 输出约定

除 `--help` 和 `--version` 外，stdout 只输出一个 JSON：`{"ok":true,"data":...}` 或 `{"ok":false,"error":{"code","message","hint"}}`。写操作不加 `--yes` 时只预览，结果带 `"dryRun":true`。

| 退出码 | 错误码          | 含义               |
| ------ | --------------- | ------------------ |
| 1      | `INTERNAL`      | 内部错误           |
| 2      | `USAGE`         | 参数或用法错误     |
| 3      | `AUTH_REQUIRED` | 需要重新登录       |
| 4      | `SITE_CHANGED`  | 接口结构变化       |
| 5      | `RATE_LIMITED`  | 被限流             |
| 6      | `UPSTREAM`      | 网站返回的其他错误 |
