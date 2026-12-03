# apollo：配置中心

CLI 只有原子操作。对比、上线前检查、出报告，按用户当时的需求现写脚本。

```bash
sitecli apollo namespace list --app <appId> --env ol              # 先看有哪些命名空间、各有多大
sitecli apollo config get --app <appId> --env ol --key <关键词>
sitecli apollo config history --app <appId> --env ol --since 7d   # 谁在什么时候改了什么
sitecli apollo config set --app <appId> --env qa --namespace <ns> --key <key> --value <值>
sitecli apollo config delete --app <appId> --env qa --namespace <ns> --key <key>
sitecli apollo namespace create --app <appId> --env qa --namespace <ns>
sitecli apollo release create --app <appId> --env qa --namespace <ns>
```

appId 不确定时先用 `sitecli develop app search` 查。

## 查询时注意

- **返回的是原始值，可能含密码和密钥**。查单个 key 用 `--key` 缩小范围；批量处理用 `--output` 写临时文件，脚本读文件，用完删除。回答和报告里敏感值要打码，除非用户明确要看。
- **看到的值不一定已生效**：`unpublished` 为 true 的是草稿，线上跑的仍是上次发布的值。`history` 是编辑记录，也不代表已发布。
- 「不存在或没有权限」无法区分，先核对 appId 大小写，再让用户确认权限。
- `history` 默认只看 `application` 命名空间，其他要指定 `--namespace`。

## 修改和发布

1. 先不加 `--yes` 预览，把 `plan` 给用户看，用户同意后用同样的参数加 `--yes`。
2. 写线上（`--env ol`）要用户明确要求并给出具体值，不要自己编值。
3. `set` 和 `delete` 只写草稿，发布后才生效。
4. **发布会带上该命名空间全部未发布的修改**。`plan.byOthers` 大于 0 说明有别人的，先提醒用户。
5. 发布走审批，返回 `workOrderId` 就够了，告诉用户工单号。**不要重复提交**，包括报错时：先让用户在 Portal 核对。审批通过前读到的仍是未发布，不是失败。

## 对比 QA 和线上

把两边的 `config get` 各用 `--output` 存一个文件，结构是 `.namespaces.<命名空间>[]`，按「命名空间 + key」比较原始值。比较结果只输出 key 和是否相同，需要看值时再取。

## 上线前检查

用户说「准备上 OL，看看要更新什么」时，不要只给全量对比，环境差异会淹没真正要改的：

1. 以线上**每个命名空间**最后一次修改的时间为基准，用 `history` 找 QA 在那之后的改动。不要用整个应用的最后修改时间，会漏项。`--since` 要覆盖到基准时间，`hasMore` 为 true 时用 `--page` 取完。
2. 线上缺少的 key 和命名空间，不论时间都列出。
3. 地址、数据库、账号、密钥这类和环境相关，需要线上专属值；超时、开关、业务参数多半要和 QA 一致。
4. 另外提示线上未发布的修改和空值。

推断线上值时，按依据从强到弱排序：

- ★★★ 同一个 QA 值在其他 key 或其他应用也出现，且那里只有一个线上值，就用它，并注明参照的 `app/ns/key`。
- ★★ 同上，但有多个候选，列出来让用户选。
- ★ 只是去掉域名里的 `.qa`、`-qa`。
- 没有依据的标「需人工」，不要编值。

相关的几个应用一起查，依据会更多。分类和推断都要请用户确认。

报告里给应用编号（`1. appId`），每个都附 QA 和线上的 Portal 链接（`config get` 返回的 `link`）。
