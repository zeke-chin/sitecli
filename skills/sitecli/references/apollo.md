# apollo：配置中心（只读）

## 常用流程

```bash
sitecli apollo config get --app <appId> --env ol --key <关键词>
sitecli apollo config diff --app <appId>                            # QA 和线上哪里不同
sitecli apollo config history --app <appId> --env ol --since 7d     # 谁在什么时候改了什么
```

appId 不确定时先用 `sitecli develop app search` 查。

## 注意

- **看到的值不一定已生效**：标了未发布的是草稿，线上跑的仍是上次发布的值。`history` 是编辑记录，也不代表已发布。
- 敏感值默认打码。只有用户明确要看明文时才加 `--show-secrets`，并且不要把明文写进文件或复述到不必要的地方。
- 「不存在或没有权限」无法区分，先核对 appId 大小写，再让用户确认权限。
- `history` 默认只看 `application` 命名空间，其他命名空间要指定 `--namespace`。
- 不支持修改和发布。用户要改配置时说明这一点，不要自己调接口。
