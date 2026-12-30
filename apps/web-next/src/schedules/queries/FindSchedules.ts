import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class FindSchedules extends UiHttpApi.QueryService<FindSchedules>()(
  "schedules/FindSchedules",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "find_schedules",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
