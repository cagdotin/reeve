import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class PreviewRecurrence extends UiHttpApi.QueryService<PreviewRecurrence>()(
  "schedules/PreviewRecurrence",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "preview_recurrence",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
