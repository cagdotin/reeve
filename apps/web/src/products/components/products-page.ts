import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { inBook, ofBook } from "#api/book-data";
import { ListItemCategories, ProductActivity } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { FacetValueSchema } from "#components/facet-values";
import { rangeStart } from "#components/insights";
import { Pane } from "#pane/components/Pane";
import { AppRoute, PRODUCT_TABS } from "#routes";
import { PRODUCT_SORTS } from "../products.ts";
import { ProductRequestSchema } from "../request.ts";
import { filterFrom } from "../search.ts";

const CompareSchema = Schema.Literals(["average", "previous"]);

const SortKeySchema = Schema.Literals(PRODUCT_SORTS);

export const ViewSchema = Schema.NullOr(Schema.Literals(PRODUCT_TABS));

const Ids = Schema.Array(Schema.String);

const ProductsPageModel = Schema.Struct({
  sort: Schema.NullOr(Schema.Struct({ key: SortKeySchema, descending: Schema.Boolean })),
  query: Schema.String,
  steering: Schema.Boolean,
  chosen: Ids,
  unfolded: Ids,
  compareTo: CompareSchema,
  request: Schema.NullOr(ProductRequestSchema),
});

export type ProductsModel = typeof ProductsPageModel.Type;

export const ProductsPageMessage = UiSchema.TaggedEnum({
  Requested: { request: ProductRequestSchema },
  ClosedRequest: {},
  Categorized: {},
  SelectedView: { view: ViewSchema },
  RequestedNew: {},
  AskedNew: {},
  ChangedAddress: { tab: Schema.Boolean },
  ClickedProduct: { name: Schema.String },
  PickedFilters: { filters: FacetValueSchema },
  ChangedFilters: { filters: FacetValueSchema },
  UpdatedQuery: { query: Schema.String },
  PickedRange: { months: Schema.NullOr(Schema.Finite) },
  PickedCompare: { compareTo: CompareSchema },
  ClickedSort: { key: SortKeySchema },
  ToggledProduct: { id: Schema.String },
  ToggledKinds: { id: Schema.String },
  ClickedArchive: { id: Schema.String, archived: Schema.Boolean },
  ClickedArchiveSelected: { ids: Ids, archived: Schema.Boolean },
  ArchivedSelected: {},
});

const sinceOf = (months: number | null) =>
  months === null ? undefined : rangeStart(today(), months);

export const ProductsPageDefinition = Html.component({
  name: "ProductsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Products"]) }),
  model: ProductsPageModel,
  message: ProductsPageMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    overview: {
      query: ProductActivity,
      args: ({ model, props, reads }) => {
        const { compareTo } = model;
        const since = sinceOf(filterFrom(props.route.search).months);
        return inBook(reads.book, since === undefined ? { compareTo } : { since, compareTo });
      },
    },
    categories: { query: ListItemCategories, args: ofBook },
  },
});
