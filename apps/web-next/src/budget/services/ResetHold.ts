import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ResetHold extends UiHttpApi.CommandService<ResetHold>()("budget/ResetHold", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "reset_hold",
  invalidates: refreshesBook,
}) {}
