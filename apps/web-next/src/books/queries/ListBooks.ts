import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListBooks extends UiHttpApi.QueryService<ListBooks>()("books/ListBooks", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_books",
  staleTime: FRESH,
  tags: [BookData],
}) {}
