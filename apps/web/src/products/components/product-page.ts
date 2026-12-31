import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { inBook } from "#api/book-data";
import { FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { PURCHASE_SORTS } from "../prices.ts";
import { CheapestStores } from "../queries/CheapestStores.ts";
import { GetProduct } from "../queries/GetProduct.ts";
import { ListItemCategories } from "../queries/ListItemCategories.ts";
import { ALL_PRODUCTS, ListProducts } from "../queries/ListProducts.ts";
import { PriceHistory } from "../queries/PriceHistory.ts";
import { ProductSummary } from "../queries/ProductSummary.ts";

const SortKeySchema = Schema.Literals(PURCHASE_SORTS);

const NamesSchema = Schema.Literals(["aliases", "kinds"]);

const DialogSchema = Schema.NullOr(Schema.Literals(["editing", "merging", "deleting"]));

const PickedStoreSchema = Schema.Struct({ payeeId: Schema.NullOr(Schema.String) });

export const ProductPageMessage = UiSchema.TaggedEnum({
  OpenedDialog: { dialog: DialogSchema },
  ClickedArchive: { archived: Schema.Boolean },
  DeletedProduct: {},
  ToggledStore: { store: PickedStoreSchema },
  ClearedStore: {},
  PickedNames: { names: NamesSchema },
  PickedRange: { months: Schema.NullOr(Schema.Finite) },
  UpdatedQuery: { query: Schema.String },
  ClickedSort: { key: SortKeySchema },
  ClickedUnassign: { line: Schema.String },
  FailedWrite: FailureSchema.fields,
});

const ProductPageModel = Schema.Struct({
  dialog: DialogSchema,
  store: Schema.NullOr(PickedStoreSchema),
  names: Schema.NullOr(NamesSchema),
  months: Schema.NullOr(Schema.Finite),
  query: Schema.String,
  sort: Schema.Struct({ key: SortKeySchema, descending: Schema.Boolean }),
});

export type ProductPageState = typeof ProductPageModel.Type;

export const ProductPageDefinition = Html.component({
  name: "ProductPage",
  props: Schema.Struct({ route: AppRoute.subset(["Product"]) }),
  model: ProductPageModel,
  message: ProductPageMessage,
  reads: { book: OpenBook },
  queries: {
    product: {
      query: GetProduct,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.route.params.product },
      }),
    },
    history: {
      query: PriceHistory,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.route.params.product },
        query: { includeChildren: true },
      }),
    },
    stores: {
      query: CheapestStores,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.route.params.product },
      }),
    },
    summary: {
      query: ProductSummary,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.route.params.product },
      }),
    },
    everyone: {
      query: ListProducts,
      args: ({ reads }) => inBook(reads.book, { limit: ALL_PRODUCTS, archived: true }),
    },
    categories: {
      query: ListItemCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
});
