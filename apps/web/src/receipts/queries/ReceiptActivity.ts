import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ReceiptActivity extends UiHttpApi.QueryService<ReceiptActivity>()(
  "receipts/ReceiptActivity",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "receipt_activity",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
