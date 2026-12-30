import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class PostSchedule extends UiHttpApi.CommandService<PostSchedule>()(
  "schedules/PostSchedule",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "post_schedule_transaction",
    invalidates: refreshesBook,
  },
) {}
