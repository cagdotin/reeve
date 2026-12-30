import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ArrangeWidgets extends UiHttpApi.CommandService<ArrangeWidgets>()(
  "dashboards/ArrangeWidgets",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_widgets",
    mode: "queue",
    invalidates: refreshesBook,
  },
) {}
