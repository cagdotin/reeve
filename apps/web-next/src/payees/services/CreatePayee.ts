import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreatePayee extends UiHttpApi.CommandService<CreatePayee>()("payees/CreatePayee", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "create_payee",
  invalidates: refreshesBook,
}) {}
