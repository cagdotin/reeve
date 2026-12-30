import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListSchedules extends UiHttpApi.QueryService<ListSchedules>()(
  "schedules/ListSchedules",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_schedules",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
