import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteRules extends UiHttpApi.CommandService<DeleteRules>()("rules/DeleteRules", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "delete_rules",
  invalidates: refreshesBook,
}) {}
