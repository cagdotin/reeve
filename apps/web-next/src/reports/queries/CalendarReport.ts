import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CalendarReport extends UiHttpApi.QueryService<CalendarReport>()(
  "reports/CalendarReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "calendar_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
