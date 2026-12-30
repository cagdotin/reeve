import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CoverOverbudgeted extends UiHttpApi.CommandService<CoverOverbudgeted>()(
  "budget/CoverOverbudgeted",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "cover_overbudgeted",
    invalidates: refreshesBook,
  },
) {}
