import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AddWidget extends UiHttpApi.CommandService<AddWidget>()("dashboards/AddWidget", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "add_widget",
  invalidates: refreshesBook,
}) {}
