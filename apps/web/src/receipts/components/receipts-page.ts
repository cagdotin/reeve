import { today } from "@reeve/contract/rules";
import { ReceiptSummary } from "@reeve/contract/catalog";
import { RECEIPT_STAGES } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { inBook, ofBook } from "#api/book-data";
import { ListItemCategories, ListReceipts, ReceiptActivity } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { FacetValueSchema } from "#components/facet-values";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { DeleteTargetSchema } from "../deletion.ts";
import { listInput, ReceiptListSchema, ReceiptSortKeySchema, spanOf } from "../list.ts";
import { listFrom } from "../search.ts";

export const ReceiptsPageMessage = UiSchema.TaggedEnum({
  RequestedNew: {},
  AskedNew: {},
  ChangedAddress: {},
  RequestedDelete: { receipt: ReceiptSummary },
  ClosedDelete: {},
  UpdatedQuery: { query: Schema.String },
  ChangedFilters: { filters: FacetValueSchema },
  PickedRange: { value: Schema.String },
  ChangedDates: { from: Schema.String, to: Schema.String },
  ClickedSort: { key: ReceiptSortKeySchema },
  ClickedStage: { stage: Schema.Literals(RECEIPT_STAGES) },
  ClickedUnfinished: {},
  ClickedStore: { store: Schema.NullOr(Schema.String) },
  ClickedCategory: { category: Schema.NullOr(Schema.String) },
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
});

export const ReceiptsPageDefinition = Html.component({
  name: "ReceiptsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Receipts"]) }),
  model: Schema.Struct({
    query: Schema.String,
    sort: ReceiptListSchema.fields.sort,
    limit: Schema.Finite,
    steering: Schema.Boolean,
    byMonth: Schema.Boolean,
    deleting: Schema.NullOr(DeleteTargetSchema),
  }),
  message: ReceiptsPageMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    overview: {
      query: ReceiptActivity,
      args: ({ model, props, reads }) => {
        const { since, until } = spanOf(listFrom(props.route.search, model), today());
        return inBook(reads.book, {
          ...(since !== undefined && { since }),
          ...(until !== undefined && { until }),
        });
      },
    },
    receipts: {
      query: ListReceipts,
      args: ({ model, props, reads }) =>
        inBook(reads.book, listInput(listFrom(props.route.search, model), today())),
    },
    categories: {
      query: ListItemCategories,
      args: ({ props, reads }) =>
        props.route.search.category === undefined ? undefined : ofBook({ reads }),
    },
  },
});
