import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateAlias extends UiHttpApi.CommandService<CreateAlias>()("products/CreateAlias", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "create_alias",
  invalidates: refreshesBook,
}) {}
