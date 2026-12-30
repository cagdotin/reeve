import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CopyWidget extends UiHttpApi.CommandService<CopyWidget>()("dashboards/CopyWidget", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "copy_widget",
  invalidates: refreshesBook,
}) {}
