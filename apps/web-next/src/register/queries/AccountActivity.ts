import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AccountActivity extends UiHttpApi.QueryService<AccountActivity>()(
  "register/AccountActivity",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "account_activity",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
