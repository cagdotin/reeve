import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SetCategoryTargets extends UiHttpApi.CommandService<SetCategoryTargets>()(
  "targets/SetCategoryTargets",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "set_category_targets",
    invalidates: refreshesBook,
  },
) {}
