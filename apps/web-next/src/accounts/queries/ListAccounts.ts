import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListAccounts extends UiHttpApi.QueryService<ListAccounts>()("accounts/ListAccounts", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_accounts",
  staleTime: FRESH,
  tags: [BookData],
}) {}
