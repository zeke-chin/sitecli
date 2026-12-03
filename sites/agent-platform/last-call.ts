import { parseJsonExact } from "@/core/json.ts";

export interface Span {
  [key: string]: unknown;
  attributes?: Record<string, unknown>;
  start_time_ms?: number;
}

export interface Trace {
  traceId: string;
  spans: Span[];
}

const startTime = (span: Span) => span.start_time_ms ?? 0;

/** 属性值都是字符串，其中的 JSON 解析成结构；截断或非 JSON 的原样保留。 */
function parse(value: unknown): unknown {
  if (typeof value !== "string") return value ?? null;
  try {
    return parseJsonExact(value);
  } catch {
    return value;
  }
}

function toInt(value: unknown): number | null {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return /^[+-]?\d+$/.test(text) ? Number(text) : null;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

const toolName = (tool: unknown) =>
  typeof tool === "object" && tool !== null && "name" in tool ? tool.name : null;

/**
 * 在全部 trace 里按开始时间取最后一个 LLM span，生成 last_llm_call.json 的内容。
 * 字段名与原 trace-dl 一致，agent-trace skill 依赖它们，不要改名。
 */
export function buildLastLlmCall(traces: Trace[], sessionId?: string) {
  const calls = traces
    .flatMap(({ traceId, spans }) =>
      spans
        .filter((span) => span.attributes?.["gen_ai.span.kind"] === "LLM")
        .map((span) => ({ traceId, span })),
    )
    .toSorted((a, b) => startTime(a.span) - startTime(b.span));
  const last = calls.at(-1);
  if (!last) return null;

  const { traceId, span } = last;
  const attributes = span.attributes ?? {};
  const attribute = (name: string) => attributes[name] ?? null;
  const inputMessages = parse(attributes["gen_ai.input.messages"]);
  const outputMessages = parse(attributes["gen_ai.output.messages"]);
  const toolDefinitions = parse(attributes["gen_ai.tool.definitions"]);

  const errorEntries = Object.entries(attributes)
    .filter(([name]) => name.startsWith("error."))
    .map(([name, value]) => [name.slice("error.".length), value] as const);
  const error: Record<string, unknown> | null =
    errorEntries.length > 0 ? Object.fromEntries(errorEntries) : null;

  const warnings: string[] = [];
  if (error) {
    const code = text(error.code) || text(error.type);
    warnings.push(`这次 LLM 调用报错：${code} ${text(error.message).slice(0, 200)}`);
  }
  if (outputMessages === null) {
    warnings.push(
      "该 LLM span 没有 gen_ai.output.messages（调用失败或流式中断），" +
        "看 error / completion_status；要看上一次成功的调用，用 calls 里倒数第二项去原始 trace 里找",
    );
  }
  if (inputMessages === null) {
    warnings.push("该 LLM span 没有 gen_ai.input.messages，上下文未被采集");
  }

  return {
    session_id: sessionId ?? attribute("gen_ai.session.id"),
    trace_id: traceId,
    span_id: span.span_id ?? null,
    run_id: attribute("gen_ai.run.id"),
    agent_id: attribute("gen_ai.agent.id"),
    model: attribute("gen_ai.request.model"),
    start_time_ms: span.start_time_ms ?? null,
    duration_ms: span.duration_ms ?? null,
    status_code: span.status_code ?? null,
    status_message: span.status_message ?? null,
    finish_reasons: parse(attributes["gen_ai.response.finish_reasons"]),
    completion_status: attribute("gen_ai.output.completion_status"),
    partial: attribute("gen_ai.output.partial"),
    error,
    usage: {
      input_tokens: toInt(attributes["gen_ai.usage.input_tokens"]),
      output_tokens: toInt(attributes["gen_ai.usage.output_tokens"]),
      total_tokens: toInt(attributes["gen_ai.usage.total_tokens"]),
      cache_read_input_tokens: toInt(attributes["gen_ai.usage.cache_read.input_tokens"]),
    },
    warnings,
    calls: calls.map((call) => ({
      trace_id: call.traceId,
      span_id: call.span.span_id ?? null,
      run_id: call.span.attributes?.["gen_ai.run.id"] ?? null,
      start_time_ms: call.span.start_time_ms ?? null,
      finish_reasons: parse(call.span.attributes?.["gen_ai.response.finish_reasons"]),
    })),
    tool_names: Array.isArray(toolDefinitions) ? toolDefinitions.map(toolName) : null,
    input_messages: inputMessages,
    output_messages: outputMessages,
    tool_definitions: toolDefinitions,
  };
}
