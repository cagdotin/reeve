import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class BankStatus extends UiHttpApi.QueryService<BankStatus>()("accounts/BankStatus", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "bank_status",
  staleTime: FRESH,
  tags: [BookData],
}) {}
