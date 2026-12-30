import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateWidget extends UiHttpApi.CommandService<UpdateWidget>()(
  "dashboards/UpdateWidget",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_widget",
    invalidates: refreshesBook,
  },
) {}
