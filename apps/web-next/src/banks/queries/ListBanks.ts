import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListBanks extends UiHttpApi.QueryService<ListBanks>()("banks/ListBanks", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_banks",
  staleTime: FRESH,
}) {}
