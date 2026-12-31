import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteCustomReport extends UiHttpApi.CommandService<DeleteCustomReport>()(
  "reports/DeleteCustomReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_custom_report",
    invalidates: refreshesBook,
  },
) {}
