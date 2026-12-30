import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateTag extends UiHttpApi.CommandService<UpdateTag>()("reports/UpdateTag", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "update_tag",
  invalidates: refreshesBook,
}) {}
