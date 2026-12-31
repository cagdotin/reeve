import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MergePayees extends UiHttpApi.CommandService<MergePayees>()("payees/MergePayees", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "merge_payees",
  invalidates: refreshesBook,
}) {}
