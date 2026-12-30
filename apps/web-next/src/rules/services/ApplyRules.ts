import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ApplyRules extends UiHttpApi.CommandService<ApplyRules>()("rules/ApplyRules", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "apply_rules",
  invalidates: refreshesBook,
}) {}
