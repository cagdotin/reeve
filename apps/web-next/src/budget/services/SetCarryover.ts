import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SetCarryover extends UiHttpApi.CommandService<SetCarryover>()("budget/SetCarryover", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "set_carryover",
  invalidates: refreshesBook,
}) {}
