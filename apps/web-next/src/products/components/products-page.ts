import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { inBook } from "#api/book-data";
import { FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { FacetValueSchema } from "#components/facet-values";
import { rangeStart } from "#components/insights";
import { AppRoute } from "#routes";
import { PRODUCT_SORTS, PRODUCT_VIEWS } from "../products.ts";
import { ListItemCategories } from "../queries/ListItemCategories.ts";
import { ProductActivity } from "../queries/ProductActivity.ts";
import { ProductRequestSchema } from "../request.ts";

export const CompareSchema = Schema.Literals(["average", "previous"]);

const SortKeySchema = Schema.Literals(PRODUCT_SORTS);

export const ViewSchema = Schema.NullOr(Schema.Literals(PRODUCT_VIEWS));

const Ids = Schema.Array(Schema.String);

const ProductsPageModel = Schema.Struct({
  months: Schema.NullOr(Schema.Finite),
  sort: Schema.Struct({ key: SortKeySchema, descending: Schema.Boolean }),
  query: Schema.String,
  filters: FacetValueSchema,
  chosen: Ids,
  unfolded: Ids,
  compareTo: CompareSchema,
  namedOnly: Schema.Boolean,
  request: Schema.NullOr(ProductRequestSchema),
});

export type ProductsModel = typeof ProductsPageModel.Type;

export const ProductsPageMessage = UiSchema.TaggedEnum({
  Requested: { request: ProductRequestSchema },
  ClosedRequest: {},
  Categorized: {},
  SelectedView: { view: ViewSchema },
  ClickedCheck: { named: Schema.Boolean },
  PickedCheckFilters: { filters: FacetValueSchema },
  ClearedNamed: {},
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
  FailedWrite: FailureSchema.fields,
});

const sinceOf = (months: number | null) =>
  months === null ? undefined : rangeStart(today(), months);

export const ProductsPageDefinition = Html.component({
  name: "ProductsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Products"]) }),
  model: ProductsPageModel,
  message: ProductsPageMessage,
  reads: { book: OpenBook },
  queries: {
    overview: {
      query: ProductActivity,
      args: ({ model, reads }) => {
        const { compareTo } = model;
        const since = sinceOf(model.months);

        return inBook(reads.book, since === undefined ? { compareTo } : { since, compareTo });
      },
    },
    categories: {
      query: ListItemCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
});
