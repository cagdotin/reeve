import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ScheduleActivity extends UiHttpApi.QueryService<ScheduleActivity>()(
  "schedules/ScheduleActivity",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "schedule_activity",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
