import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CleanupTemplates extends UiHttpApi.CommandService<CleanupTemplates>()(
  "targets/CleanupTemplates",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "cleanup_templates",
    invalidates: refreshesBook,
  },
) {}
