# develop 工单接口

2026-12-03 整理。接口线索来自同事的 `wm-cicd` skill，参数和按钮规则在流程中心前端 `yi-process` 0.2.4 的 JS 里核对过，读接口用真实请求验证过。前缀 `/process/default/api/work-flow`。

## 读接口

- `list`（POST）：`type` 0 我发起的、1 待办、2 已办，`current`、`size`、`status`（数组）、`startDate`、`endDate`（毫秒）。已办的外层是审批记录，**它的 `id` 不是工单号**，工单在 `workorder` 里。翻过最后一页时报 1009000400「服务器开小差了」。
- `detail/{工单号}/0`（GET）：`processing` 为真的是当前节点。工单不存在时也报「无权限」。
- `getWdpOpenTempList`（POST）：能发起的工单类型和表单。`template`（GET）是全部类型，只用于过滤，CLI 没用。
- `optionalValue/{脚本名}/choices`（POST）：远程选项，`all_args` 是已填的表单，`input_value` 是搜索词。成功时 `msg_code` 是 `0000`。
- 时间是不带时区的北京时间。登录账号名等于工单里的 `applicant__username`、`applicantLdap`。

## 写接口

都是 POST，body 为 `{id}`：`{id}/agree`、`{id}/reject?description=原因`、`{id}/cancel`、`{id}/reminder`。发起是 `create/workOrder`，`{templateId: 模板的 id, templateMap: 表单}`。

- **`agree` 有两种含义**：当前节点 `exec` 为真时是「发起人执行」，会真正执行变更；否则是审批同意。CLI 拆成 `ticket execute` 和 `ticket approve`，不要合并。
- 撤销、催办：只限自己发起、状态 1、4、5。
- 单选提交 `{label, value}`（默认值也是），多选是它的数组，Boolean 默认 false。
- 当前能发起的类型只用到 Char、Choice、MultipleChoice、Boolean、Group。其他类型报错，不猜格式。

## 没有验证

- **所有写操作都没有真实执行过**，只验证了预览和拒绝。
- 待办列表的真实数据（当时为空），结构按已办推断。
- 有等待处理节点的工单详情，`exec`、`approvers_username` 的真实取值，规则只来自前端代码和单元测试。
- Group 字段的提交。

## 没有做

审批委托（`query|create|delete/proxy/approval`）：会把全部待审批交给别人，影响范围大，时间格式也没有核对。
