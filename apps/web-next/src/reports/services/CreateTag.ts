import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateTag extends UiHttpApi.CommandService<CreateTag>()("reports/CreateTag", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "create_tag",
  invalidates: refreshesBook,
}) {}
