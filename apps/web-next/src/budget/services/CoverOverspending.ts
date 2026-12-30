import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CoverOverspending extends UiHttpApi.CommandService<CoverOverspending>()(
  "budget/CoverOverspending",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "cover_overspending",
    invalidates: refreshesBook,
  },
) {}
