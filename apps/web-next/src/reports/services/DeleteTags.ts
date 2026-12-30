import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteTags extends UiHttpApi.CommandService<DeleteTags>()("reports/DeleteTags", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "delete_tags",
  invalidates: refreshesBook,
}) {}
