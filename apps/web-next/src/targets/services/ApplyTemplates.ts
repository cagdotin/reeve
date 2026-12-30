import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ApplyTemplates extends UiHttpApi.CommandService<ApplyTemplates>()(
  "targets/ApplyTemplates",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "apply_templates",
    invalidates: refreshesBook,
  },
) {}
