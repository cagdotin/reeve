import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RestoreDismissedImports extends UiHttpApi.CommandService<RestoreDismissedImports>()(
  "banks/RestoreDismissedImports",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "restore_dismissed_imports",
    invalidates: refreshesBook,
  },
) {}
