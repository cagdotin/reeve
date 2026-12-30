import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateBook extends UiHttpApi.CommandService<CreateBook>()("books/CreateBook", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "create_book",
  invalidates: refreshesBook,
}) {}
