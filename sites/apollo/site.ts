import { defineSite } from "@/core/define.ts";
import { auth } from "./client.ts";
import configDelete from "./commands/config-delete.ts";
import configGet from "./commands/config-get.ts";
import configHistory from "./commands/config-history.ts";
import configSet from "./commands/config-set.ts";
import namespaceCreate from "./commands/namespace-create.ts";
import namespaceList from "./commands/namespace-list.ts";
import releaseCreate from "./commands/release-create.ts";

export default defineSite({
  auth,
  groups: {
    config: {
      description: "应用配置",
      commands: {
        get: configGet,
        history: configHistory,
        set: configSet,
        delete: configDelete,
      },
    },
    namespace: {
      description: "命名空间",
      commands: { list: namespaceList, create: namespaceCreate },
    },
    release: { description: "发布", commands: { create: releaseCreate } },
  },
});
