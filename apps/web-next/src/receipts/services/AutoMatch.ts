import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AutoMatch extends UiHttpApi.CommandService<AutoMatch>()("receipts/AutoMatch", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "auto_match_receipts",
  invalidates: refreshesBook,
}) {}
