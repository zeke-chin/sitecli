import { expect, test } from "bun:test";
import { envelopeSchema } from "../sites/develop/client.ts";

test("能识别没有 data 字段的登录失效响应", () => {
  const body = {
    message: "未找到登录信息，请重新登录",
    code: "LOGIN_ERROR",
    error: "未找到登录信息",
  };
  expect(envelopeSchema.safeParse(body).data?.code).toBe("LOGIN_ERROR");
});
