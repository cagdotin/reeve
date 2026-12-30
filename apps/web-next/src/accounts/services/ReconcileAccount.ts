import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ReconcileAccount extends UiHttpApi.CommandService<ReconcileAccount>()(
  "accounts/ReconcileAccount",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "reconcile_account",
    invalidates: refreshesBook,
  },
) {}
