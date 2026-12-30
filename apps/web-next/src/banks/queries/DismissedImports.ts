import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DismissedImports extends UiHttpApi.QueryService<DismissedImports>()(
  "banks/DismissedImports",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_dismissed_imports",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
