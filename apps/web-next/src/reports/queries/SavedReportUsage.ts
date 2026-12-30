import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SavedReportUsage extends UiHttpApi.QueryService<SavedReportUsage>()(
  "reports/SavedReportUsage",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "get_saved_report_usage",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
