import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ApplyCategoryTemplates extends UiHttpApi.CommandService<ApplyCategoryTemplates>()(
  "targets/ApplyCategoryTemplates",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "apply_category_templates",
    invalidates: refreshesBook,
  },
) {}
