import { today } from "@reeve/contract/rules";
import { RECEIPT_CHECKS, ReceiptSummary } from "@reeve/contract/catalog";
import { RECEIPT_STAGES } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { inBook } from "#api/book-data";
import { FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { FacetValueSchema } from "#components/facet-values";
import { AppRoute } from "#routes";
import { DeleteTargetSchema } from "../deletion.ts";
import {
  CategoryFocusSchema,
  listInput,
  ReceiptListSchema,
  ReceiptSortKeySchema,
  spanOf,
} from "../list.ts";
import { ListReceipts } from "../queries/ListReceipts.ts";
import { ReceiptActivity } from "../queries/ReceiptActivity.ts";

const DialogSchema = UiSchema.TaggedEnum({
  Creating: {},
  Deleting: { target: DeleteTargetSchema },
});

export const receiptsDialog = DialogSchema;

export const ReceiptsPageMessage = UiSchema.TaggedEnum({
  RequestedNew: {},
  RequestedDelete: { receipt: ReceiptSummary },
  ClosedDialog: {},
  UpdatedQuery: { query: Schema.String },
  ChangedFilters: { filters: FacetValueSchema },
  PickedRange: { value: Schema.String },
  ChangedDates: { from: Schema.String, to: Schema.String },
  ClickedSort: { key: ReceiptSortKeySchema },
  ClickedStage: { stage: Schema.Literals(RECEIPT_STAGES) },
  ClickedUnfinished: {},
  ClickedCheck: { check: Schema.Literals(RECEIPT_CHECKS) },
  ClickedStore: { store: Schema.NullOr(Schema.String) },
  ClickedCategory: { category: CategoryFocusSchema },
  ClickedMonth: { month: Schema.String },
  ClearedFocus: {},
  ClearedCategory: {},
  ClearedMonth: {},
  ClickedAllTime: {},
  ClickedMore: {},
  ToggledMonths: { byMonth: Schema.Boolean },
  ClickedAutoMatch: {},
  SucceededAutoMatch: {
    linked: Schema.Finite,
    ambiguous: Schema.Finite,
    unmatched: Schema.Finite,
  },
  FailedAutoMatch: FailureSchema.fields,
});

export const ReceiptsPageDefinition = Html.component({
  name: "ReceiptsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Receipts"]) }),
  model: Schema.Struct({
    list: ReceiptListSchema,
    byMonth: Schema.Boolean,
    dialog: Schema.NullOr(DialogSchema),
  }),
  message: ReceiptsPageMessage,
  reads: { book: OpenBook },
  queries: {
    overview: {
      query: ReceiptActivity,
      args: ({ model, reads }) => {
        const { since, until } = spanOf(model.list, today());

        return inBook(reads.book, {
          ...(since !== undefined && { since }),
          ...(until !== undefined && { until }),
        });
      },
    },
    receipts: {
      query: ListReceipts,
      args: ({ model, reads }) => inBook(reads.book, listInput(model.list, today())),
    },
  },
});
