import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class Undo extends UiHttpApi.CommandService<Undo>()("undo/Undo", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "undo",
  invalidates: refreshesBook,
}) {}
