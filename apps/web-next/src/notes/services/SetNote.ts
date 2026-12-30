import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SetNote extends UiHttpApi.CommandService<SetNote>()("notes/SetNote", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "set_note",
  invalidates: refreshesBook,
}) {}
