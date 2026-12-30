import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class GetCategoryTargets extends UiHttpApi.QueryService<GetCategoryTargets>()(
  "targets/GetCategoryTargets",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "get_category_targets",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
