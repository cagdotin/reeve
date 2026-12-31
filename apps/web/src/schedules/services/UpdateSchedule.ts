import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateSchedule extends UiHttpApi.CommandService<UpdateSchedule>()(
  "schedules/UpdateSchedule",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_schedule",
    invalidates: refreshesBook,
  },
) {}
