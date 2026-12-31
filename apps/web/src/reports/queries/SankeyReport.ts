import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SankeyReport extends UiHttpApi.QueryService<SankeyReport>()("reports/SankeyReport", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "sankey_report",
  staleTime: FRESH,
  tags: [BookData],
}) {}
