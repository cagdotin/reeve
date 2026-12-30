import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class NetWorthReport extends UiHttpApi.QueryService<NetWorthReport>()(
  "reports/NetWorthReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "net_worth_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
