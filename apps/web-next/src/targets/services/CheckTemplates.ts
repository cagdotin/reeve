import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { ReeveClient } from "#api/services/ReeveClient";

export class CheckTemplates extends UiHttpApi.CommandService<CheckTemplates>()(
  "targets/CheckTemplates",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "check_templates",
  },
) {}
