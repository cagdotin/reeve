import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CompleteSchedule extends UiHttpApi.CommandService<CompleteSchedule>()(
  "schedules/CompleteSchedule",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "complete_schedule",
    invalidates: refreshesBook,
  },
) {}
