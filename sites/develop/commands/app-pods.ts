import { z } from "zod";
import { defineCommand } from "@/core/define.ts";
import { ENV_IDS, post, resolveTarget, targetArgs } from "../client.ts";
import { CONTAINER, podSchema, toPod } from "../container.ts";

export default defineCommand({
  description: "查看应用当前的 Pod：是否就绪、重启次数、容器状态和上次退出原因",
  access: "read",
  args: z.object(targetArgs),
  async run({ args }) {
    // 应用或集群不存在时平台也返回 records: null，所以先用 resolveTarget 确认。
    const { cluster } = await resolveTarget(args);
    const { records } = await post(
      `${CONTAINER}/k8s/pod/getList`,
      z.object({ records: z.array(podSchema).nullable() }),
      // 平台不分页，size 不生效，一次返回全部。
      { appId: args.app, env: ENV_IDS[args.env], clusterName: cluster, current: 1, size: 50 },
    );
    const pods = (records ?? []).map(toPod);
    return { cluster, total: pods.length, ready: pods.filter((pod) => pod.ready).length, pods };
  },
});
