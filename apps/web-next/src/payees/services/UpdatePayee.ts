import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdatePayee extends UiHttpApi.CommandService<UpdatePayee>()("payees/UpdatePayee", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "update_payee",
  invalidates: refreshesBook,
}) {}
