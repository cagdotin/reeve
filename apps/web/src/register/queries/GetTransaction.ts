import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class GetTransaction extends UiHttpApi.QueryService<GetTransaction>()(
  "register/GetTransaction",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "get_transaction",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
