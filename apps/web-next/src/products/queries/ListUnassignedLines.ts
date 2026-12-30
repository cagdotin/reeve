import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListUnassignedLines extends UiHttpApi.QueryService<ListUnassignedLines>()(
  "products/ListUnassignedLines",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_unassigned_lines",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
