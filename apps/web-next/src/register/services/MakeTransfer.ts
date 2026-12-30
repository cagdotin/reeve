import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MakeTransfer extends UiHttpApi.CommandService<MakeTransfer>()(
  "register/MakeTransfer",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "make_transfer",
    invalidates: refreshesBook,
  },
) {}
