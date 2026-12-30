import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class PreviewTargets extends UiHttpApi.QueryService<PreviewTargets>()(
  "targets/PreviewTargets",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "preview_category_targets",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
