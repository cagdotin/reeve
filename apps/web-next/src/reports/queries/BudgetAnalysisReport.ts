import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class BudgetAnalysisReport extends UiHttpApi.QueryService<BudgetAnalysisReport>()(
  "reports/BudgetAnalysisReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "budget_analysis_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
