import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RemoveWidget extends UiHttpApi.CommandService<RemoveWidget>()(
  "dashboards/RemoveWidget",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "remove_widget",
    invalidates: refreshesBook,
  },
) {}
