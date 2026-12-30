import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CashFlowReport extends UiHttpApi.QueryService<CashFlowReport>()(
  "reports/CashFlowReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "cash_flow_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
