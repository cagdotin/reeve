import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { ReeveClient } from "#api/services/ReeveClient";

export class ServerAddress extends UiHttpApi.QueryService<ServerAddress>()(
  "settings/ServerAddress",
  {
    api: Api,
    client: ReeveClient,
    group: "app",
    endpoint: "connection",
    staleTime: "Infinity",
  },
) {}
