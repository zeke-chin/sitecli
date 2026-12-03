import { expect, test } from "bun:test";
import { toChange } from "../sites/develop/changes.ts";
import { formatBeijing, toPod } from "../sites/develop/container.ts";
import { parseRange } from "../sites/develop/range.ts";

const change = (code: string, external: unknown) => ({
  auditEventCode: code,
  auditEventTime: "2026-12-03T09:53:27.215+00:00",
  userName: "someone",
  clue: { env: "online", cluster: "k8s-online" },
  externalData: JSON.stringify(external),
});

test("容器接口的时间按北京时间解析", () => {
  expect(Date.parse(formatBeijing("2026-12-03 18:00:00") ?? "")).toBe(
    Date.parse("2026-12-03T10:00:00Z"),
  );
  expect(formatBeijing(null)).toBeNull();
});

test("没重启过的 Pod 没有上次退出", () => {
  const container = { name: "app", restartCount: 0, currentStatus: "running" };
  const pod = {
    name: "a-1",
    phase: "Running",
    restartCount: 0,
    startTime: "2026-12-03 18:00:00",
    readyCondition: { status: "True" },
    containerList: [container],
  };
  expect(toPod(pod)).toMatchObject({ ready: true, restarts: 0 });
  expect(toPod(pod).containers[0]?.lastExit).toBeNull();
  const restarted = {
    ...pod,
    readyCondition: { status: "False", message: "containers with unready status" },
    containerList: [{ ...container, status: "terminated", reason: "Error" }],
  };
  expect(toPod(restarted)).toMatchObject({
    ready: false,
    notReady: "containers with unready status",
  });
  expect(toPod(restarted).containers[0]?.lastExit?.reason).toBe("Error");
});

test("变更记录的发布编号，两种来源都能取到", () => {
  const pipeline = change("cicd#ExecutePublish", { data: { id: 1, imageName: "x:1" } });
  expect(toChange(pipeline, false)).toMatchObject({ env: "ol", deployId: 1, image: "x:1" });
  const approved = change("cicd#ExecutePublish", { data: { recordId: 2 } });
  expect(toChange(approved, false).deployId).toBe(2);
  // 其他事件的 id 不是发布编号。
  expect(
    toChange(change("container-manage#DeleteHPA", { request: { body: { id: 3 } } }), false)
      .deployId,
  ).toBeUndefined();
});

test("变更明细只在 full 时返回，且不含响应里的令牌", () => {
  const login = change("container-manage#LogOnTerminal", {
    request: { body: {} },
    response: { errcode: 0, data: "secret-token" },
  });
  expect("detail" in toChange(login, false)).toBe(false);
  expect(JSON.stringify(toChange(login, true))).not.toContain("secret-token");
  const failed = change("x", { request: { body: {} }, response: { errcode: 1, errmsg: "没权限" } });
  expect(toChange(failed, false)).toMatchObject({ error: "没权限" });
});

test("时间范围必须先早后晚", () => {
  expect(() =>
    parseRange({ since: "1h", start: "2026-12-03 10:00:00", end: "2026-12-02 10:00:00" }),
  ).toThrow("早于");
  const { begin, end } = parseRange({ since: "1h" });
  expect(end - begin).toBe(3600e3);
});
