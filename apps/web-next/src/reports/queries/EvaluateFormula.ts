import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class EvaluateFormula extends UiHttpApi.QueryService<EvaluateFormula>()(
  "reports/EvaluateFormula",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "evaluate_formula",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
