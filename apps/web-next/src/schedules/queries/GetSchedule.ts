import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class GetSchedule extends UiHttpApi.QueryService<GetSchedule>()("schedules/GetSchedule", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "get_schedule",
  staleTime: FRESH,
  tags: [BookData],
}) {}
