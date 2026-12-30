import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListPayees extends UiHttpApi.QueryService<ListPayees>()("payees/ListPayees", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_payees",
  staleTime: FRESH,
  tags: [BookData],
}) {}
