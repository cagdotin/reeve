import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SkipScheduleDate extends UiHttpApi.CommandService<SkipScheduleDate>()(
  "schedules/SkipScheduleDate",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "skip_schedule_date",
    invalidates: refreshesBook,
  },
) {}
