import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { CliError } from "@/core/errors.ts";
import { CICD, fetchJob, pickStage } from "../cicd.ts";
import { post } from "../client.ts";

/** 没有日志时平台返回「无日志信息......」，不是空字符串。 */
const isEmptyLog = (text: string) => text.trim() === "" || /^无日志信息\.*$/.test(text.trim());

export default defineCommand({
  description: "查看流水线某个阶段的构建或发布日志",
  notes: `阶段:
  日志按阶段分开。不填 --stage 时自动选：失败的 > 执行中的 > 已取消的 > 最后一个成功的。
  返回的 stage 是实际取的阶段，stages 列出全部阶段和状态。
  一个阶段有多个任务时，每个任务的日志分开放在 tasks 里。

没有日志:
  较早的执行或没跑到的阶段可能没有日志，此时 available 为 false，不代表没有报错。`,
  access: "read",
  positional: ["job"],
  args: z.object({
    job: z.string().min(1).describe("报告编号或报告页网址，编号用 pipeline history 查找"),
    stage: z.string().optional().describe("阶段名，如 镜像构建、发布；默认自动选"),
    tail: z.number().int().min(1).max(10000).default(200).describe("每个任务只返回末尾多少行"),
    output: z.string().optional().describe("把完整日志写入文件，只返回路径和行数"),
  }),
  async run({ args }) {
    const { jobId, stages } = await fetchJob(args.job);
    const stage = args.stage ? stages.find(({ name }) => name === args.stage) : pickStage(stages);
    if (!stage) {
      const names = stages.map(({ name }) => name).join(", ");
      throw new CliError("USAGE", `没有阶段 ${args.stage ?? ""}`, `可选: ${names}`);
    }

    const tasks = await Promise.all(
      stage.tasks.map(async ({ name, nodeId, status, statusText }) => {
        const { logs } = await post(
          `${CICD}/pipeline/getLogPipeline`,
          z.object({ logs: z.string().nullable() }),
          { jobId, nodeId },
        );
        const text = logs ?? "";
        const available = !isEmptyLog(text);
        const lines = available ? text.trimEnd().split("\n") : [];
        return { name, status, statusText, available, lines };
      }),
    );
    const summary = {
      jobId,
      stage: stage.name,
      stages: stages.map(({ name, status, statusText }) => ({ name, status, statusText })),
    };

    if (args.output) {
      const found = tasks.filter(({ available }) => available);
      const path = resolve(args.output);
      const content = found.map(({ name, lines }) => `=== ${name} ===\n${lines.join("\n")}\n`);
      if (found.length > 0) await writeFile(path, content.join("\n"), { mode: 0o600 });
      return {
        ...summary,
        output: found.length > 0 ? path : null,
        tasks: tasks.map(({ lines, ...task }) => ({ ...task, totalLines: lines.length })),
      };
    }
    return {
      ...summary,
      tasks: tasks.map(({ lines, ...task }) => {
        const tail = lines.slice(-args.tail);
        return {
          ...task,
          totalLines: lines.length,
          truncated: tail.length < lines.length,
          log: tail.join("\n"),
        };
      }),
    };
  },
});
