import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class PayeeActivity extends UiHttpApi.QueryService<PayeeActivity>()("payees/PayeeActivity", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "payee_activity",
  staleTime: FRESH,
  tags: [BookData],
}) {}
