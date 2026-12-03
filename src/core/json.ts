declare global {
  interface JSON {
    rawJSON(text: string): unknown;
    parse(
      text: string,
      reviver: (key: string, value: unknown, context: { source?: string }) => unknown,
    ): unknown;
  }
}

/** 解析 JSON，超出安全范围的整数（如 19 位 ID）保留原文，再序列化时不丢精度。 */
export function parseJsonExact(text: string): unknown {
  return JSON.parse(text, (_key: string, value: unknown, { source }: { source?: string }) =>
    typeof value === "number" && source && /^-?\d+$/.test(source) && !Number.isSafeInteger(value)
      ? JSON.rawJSON(source)
      : value,
  );
}

/** 读取响应里的 JSON，不是 JSON 时返回 undefined。业务接口都用它，不要用 response.json()。 */
export async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return parseJsonExact(text);
  } catch {
    return undefined;
  }
}
