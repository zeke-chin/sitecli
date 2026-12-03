import { expect, test } from "bun:test";
import {
  DEPLOY_STATUS,
  describeStatus,
  envName,
  formatSeconds,
  JOB_STATUS,
  parseJobId,
  pickStage,
  stageStatus,
} from "../sites/develop/cicd.ts";

const statusOf = (...codes: (number | null)[]) => stageStatus(codes.map((c) => ({ status: c })));

const pick = (...codes: number[]) =>
  pickStage(codes.map((status, index) => ({ status, index })))?.index;

test("报告编号支持编号和网址", () => {
  expect(parseJobId("842040")).toBe("842040");
  const url = "http://develop.internal.weimob.com/app/x/cicd/pipeline/report/842040";
  expect(parseJobId(url)).toBe("842040");
  expect(parseJobId(`${url}/?a=1`)).toBe("842040");
  expect(() => parseJobId("http://a.test/other")).toThrow("报告编号有误");
});

test("流水线和发布是两套状态码，未知的不猜", () => {
  expect(describeStatus(JOB_STATUS, 5)).toEqual({ status: 5, statusText: "已取消" });
  expect(describeStatus(DEPLOY_STATUS, 5)).toEqual({ status: 5, statusText: "发布成功" });
  expect(describeStatus(JOB_STATUS, 99)).toEqual({ status: 99, statusText: "未知" });
});

test("阶段状态取任务中最需要关注的", () => {
  expect(statusOf(0, 0)).toBe(0);
  expect(statusOf(0, 1, 3)).toBe(1);
  expect(statusOf(0, null)).toBeNull();
});

test("自动选择要看日志的阶段", () => {
  expect(pick(0, 1)).toBe(1);
  expect(pick(0, 2, 3)).toBe(1);
  expect(pick(5, 3)).toBe(0);
  expect(pick(0, 0)).toBe(1);
  expect(pick(3, 3)).toBe(0);
});

test("环境编号和秒级时间", () => {
  expect([envName(4), envName("2"), envName("3"), envName(null)]).toEqual(["ol", "qa", "3", null]);
  expect(formatSeconds("0")).toBeNull();
  expect(Date.parse(formatSeconds("1793953470") ?? "")).toBe(1793953470000);
});
