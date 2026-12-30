import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateSavedReport extends UiHttpApi.CommandService<UpdateSavedReport>()(
  "reports/UpdateSavedReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_saved_report",
    invalidates: refreshesBook,
  },
) {}
