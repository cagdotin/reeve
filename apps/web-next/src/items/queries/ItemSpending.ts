import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ItemSpending extends UiHttpApi.QueryService<ItemSpending>()("items/ItemSpending", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "item_spending",
  staleTime: FRESH,
  tags: [BookData],
}) {}
