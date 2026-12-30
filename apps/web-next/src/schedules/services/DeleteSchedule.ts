import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteSchedule extends UiHttpApi.CommandService<DeleteSchedule>()(
  "schedules/DeleteSchedule",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_schedule",
    invalidates: refreshesBook,
  },
) {}
