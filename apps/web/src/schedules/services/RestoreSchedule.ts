import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RestoreSchedule extends UiHttpApi.CommandService<RestoreSchedule>()(
  "schedules/RestoreSchedule",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "restore_schedule",
    invalidates: refreshesBook,
  },
) {}
