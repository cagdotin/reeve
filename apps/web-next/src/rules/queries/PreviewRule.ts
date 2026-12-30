import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class PreviewRule extends UiHttpApi.QueryService<PreviewRule>()("rules/PreviewRule", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "preview_rule",
  staleTime: FRESH,
  tags: [BookData],
}) {}
