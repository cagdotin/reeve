import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ApplyGroupTemplates extends UiHttpApi.CommandService<ApplyGroupTemplates>()(
  "targets/ApplyGroupTemplates",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "apply_group_templates",
    invalidates: refreshesBook,
  },
) {}
