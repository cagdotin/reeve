import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class OverwriteTemplates extends UiHttpApi.CommandService<OverwriteTemplates>()(
  "targets/OverwriteTemplates",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "overwrite_templates",
    invalidates: refreshesBook,
  },
) {}
