import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RejectAlias extends UiHttpApi.CommandService<RejectAlias>()("products/RejectAlias", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "reject_alias",
  invalidates: refreshesBook,
}) {}
