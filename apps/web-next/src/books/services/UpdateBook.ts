import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateBook extends UiHttpApi.CommandService<UpdateBook>()("books/UpdateBook", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "update_book",
  invalidates: refreshesBook,
}) {}
