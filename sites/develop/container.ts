import { z } from "zod";
import { formatTime } from "@/core/time.ts";

export const CONTAINER = "/container-manage/container/api";

const text = z.string().nullish();

export const podSchema = z.object({
  name: z.string(),
  phase: z.string(),
  podIp: text,
  hostIp: text,
  image: text,
  startTime: text,
  restartCount: z.number(),
  readyCondition: z.object({ status: z.string(), reason: text, message: text }).nullish(),
  containerList: z
    .array(
      z.object({
        name: z.string(),
        cpuLimit: text,
        memoryLimit: text,
        restartCount: z.number(),
        // 不带 current 前缀的是上一次退出的状态，没重启过时为 null。
        startTime: text,
        status: text,
        reason: text,
        message: text,
        currentStartTime: text,
        currentStatus: text,
        currentReason: text,
        currentMessage: text,
      }),
    )
    .nullable(),
});

/** 容器接口的时间是不带时区的北京时间。 */
export function formatBeijing(value: string | null | undefined): string | null {
  return value ? formatTime(Date.parse(`${value.replace(" ", "T")}+08:00`)) : null;
}

export function toPod(pod: z.output<typeof podSchema>) {
  const ready = pod.readyCondition?.status === "True";
  return {
    name: pod.name,
    phase: pod.phase,
    ready,
    ...(ready ? {} : { notReady: pod.readyCondition?.message ?? pod.readyCondition?.reason }),
    restarts: pod.restartCount,
    started: formatBeijing(pod.startTime),
    ip: pod.podIp,
    node: pod.hostIp,
    image: pod.image,
    containers: (pod.containerList ?? []).map((item) => ({
      name: item.name,
      status: item.currentStatus,
      reason: item.currentReason,
      message: item.currentMessage,
      // 没在运行时为 null。Pod 的 lastRestartTime 这时会变成 Pod 创建时间，不能用。
      started: formatBeijing(item.currentStartTime),
      restarts: item.restartCount,
      lastExit: item.status
        ? {
            status: item.status,
            reason: item.reason,
            message: item.message,
            started: formatBeijing(item.startTime),
          }
        : null,
      cpuLimit: item.cpuLimit,
      memoryLimit: item.memoryLimit,
    })),
  };
}
