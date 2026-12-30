import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class HoldForNextMonth extends UiHttpApi.CommandService<HoldForNextMonth>()(
  "budget/HoldForNextMonth",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "hold_for_next_month",
    invalidates: refreshesBook,
  },
) {}
