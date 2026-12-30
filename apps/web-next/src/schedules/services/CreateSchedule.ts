import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateSchedule extends UiHttpApi.CommandService<CreateSchedule>()(
  "schedules/CreateSchedule",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_schedule",
    invalidates: refreshesBook,
  },
) {}
