import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateSavedReport extends UiHttpApi.CommandService<CreateSavedReport>()(
  "reports/CreateSavedReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_saved_report",
    invalidates: refreshesBook,
  },
) {}
