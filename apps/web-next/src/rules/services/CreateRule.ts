import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateRule extends UiHttpApi.CommandService<CreateRule>()("rules/CreateRule", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "create_rule",
  invalidates: refreshesBook,
}) {}
