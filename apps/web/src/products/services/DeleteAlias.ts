import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteAlias extends UiHttpApi.CommandService<DeleteAlias>()("products/DeleteAlias", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "delete_alias",
  invalidates: refreshesBook,
}) {}
