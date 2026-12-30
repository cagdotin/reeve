import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SetDefaultBook extends UiHttpApi.CommandService<SetDefaultBook>()(
  "books/SetDefaultBook",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "set_default_book",
    invalidates: refreshesBook,
  },
) {}
