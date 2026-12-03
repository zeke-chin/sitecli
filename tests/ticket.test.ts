import { expect, test } from "bun:test";
import { buildForm, type Template } from "../sites/develop/ticket-form.ts";
import { assertAllowed, describeArgs, type TicketDetail } from "../sites/develop/tickets.ts";

const ticket = (
  status: number,
  node?: { approvers_username?: string[]; exec?: boolean },
): TicketDetail => ({
  template: {},
  workOrder: { status, statusDisplay: "状态", applicantLdap: "me" },
  allFlow: node ? [{ processing: true, ...node }] : [{ processing: false }],
});

test("审批和发起人执行不会混用", () => {
  const approving = ticket(1, { approvers_username: ["boss"] });
  expect(() => assertAllowed("approve", approving, "boss")).not.toThrow();
  expect(() => assertAllowed("reject", approving, "boss")).not.toThrow();
  expect(() => assertAllowed("approve", approving, "me")).toThrow("审批人里没有你");
  expect(() => assertAllowed("execute", approving, "me")).toThrow("不是发起人执行");

  const executing = ticket(1, { approvers_username: ["me"], exec: true });
  expect(() => assertAllowed("execute", executing, "me")).not.toThrow();
  expect(() => assertAllowed("approve", executing, "me")).toThrow("发起人执行");
  expect(() => assertAllowed("execute", executing, "boss")).toThrow("只有发起人");
});

test("撤销和催办只限自己发起且未处理的工单", () => {
  expect(() => assertAllowed("cancel", ticket(1), "me")).not.toThrow();
  expect(() => assertAllowed("remind", ticket(1), "other")).toThrow("只能操作自己发起的");
  expect(() => assertAllowed("cancel", ticket(8), "me")).toThrow("不能撤销");
  expect(() => assertAllowed("approve", ticket(8), "me")).toThrow("没有等待处理的节点");
});

test("申请内容用显示名，隐藏密码字段", () => {
  const schema = { a: { type: "Char", label: "应用" }, p: { type: "Password", label: "密码" } };
  const args = { a: { label: "名字", value: "x" }, p: "secret", empty: "" };
  expect(describeArgs(args, schema)).toEqual([
    { key: "a", label: "应用", value: "名字" },
    { key: "p", label: "密码", value: "<已隐藏>" },
  ]);
});

const template: Template = {
  id: 1,
  name: "t",
  application_schema: {
    kind: {
      type: "Choice",
      required: true,
      choices: [
        ["new", "新建"],
        ["del", "下线"],
      ],
    },
    tags: {
      type: "MultipleChoice",
      choices: [
        ["a", "甲"],
        ["b", "乙"],
      ],
    },
    hours: { type: "Choice", default: "1", choices: [["1", "一小时"]] },
    urgent: { type: "Boolean" },
    reason: { type: "Char", required: true },
    at: { type: "DateTime" },
  },
};

test("表单转成页面提交的格式", async () => {
  const { values, missing } = await buildForm(template, ["kind=新建", "tags=a, 乙", "reason=a=b"]);
  expect(missing).toEqual([]);
  expect(values).toEqual({
    kind: { label: "新建", value: "new" },
    tags: [
      { label: "甲", value: "a" },
      { label: "乙", value: "b" },
    ],
    hours: { label: "一小时", value: "1" },
    urgent: false,
    reason: "a=b",
  });
});

test("表单缺字段、选项不存在和不支持的类型", async () => {
  expect((await buildForm(template, [])).missing).toEqual(["kind", "reason"]);
  expect(buildForm(template, ["kind=x"])).rejects.toThrow("没有选项");
  expect(buildForm(template, ["nope=x"])).rejects.toThrow("--set 有误");
  expect(buildForm(template, ["at=2026-12-03"])).rejects.toThrow("还不支持");
});
