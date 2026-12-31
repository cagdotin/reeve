import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListScheduledTransactions extends UiHttpApi.QueryService<ListScheduledTransactions>()(
  "schedules/ListScheduledTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_scheduled_transactions",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
