import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeletePayees extends UiHttpApi.CommandService<DeletePayees>()("payees/DeletePayees", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "delete_payees",
  invalidates: refreshesBook,
}) {}
