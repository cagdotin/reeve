import type { PricePoint, Product } from "@reeve/contract/catalog";
import type { Unit } from "@reeve/contract/receipts";
import { today } from "@reeve/contract/rules";
import { Layer, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component } from "effect/ui";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Archive, Ellipsis, Merge, Trash2 } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { describeFailure } from "#api/failure";
import { reported } from "#api/reported";
import { InsightPanel } from "#components/insight-card";
import { nextSort, rangeStart } from "#components/insights";
import { RangeChoice } from "#components/RangeChoice";
import { FilterBar, FilterChip, TableEmpty } from "#components/table";
import { goToRoute } from "#navigation";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { QueryFailure } from "#shell/components/QueryFailure";
import { notifyFailure } from "#toasts/services/Notify";
import {
  buyAdvice,
  matchesPurchase,
  PURCHASE_DESCENDING,
  PURCHASE_SORT,
  sortPurchases,
} from "../prices.ts";
import type { StoreLike } from "../prices.ts";
import { CheapestStores } from "../queries/CheapestStores.ts";
import { GetProduct } from "../queries/GetProduct.ts";
import { ListAliases } from "../queries/ListAliases.ts";
import { ListItemCategories } from "../queries/ListItemCategories.ts";
import { ListProducts } from "../queries/ListProducts.ts";
import { PriceHistory } from "../queries/PriceHistory.ts";
import { ProductActivity } from "../queries/ProductActivity.ts";
import { ProductSummary } from "../queries/ProductSummary.ts";
import { refOf } from "../request.ts";
import { AssignProduct } from "../services/AssignProduct.ts";
import { CreateAlias } from "../services/CreateAlias.ts";
import { DeleteAlias } from "../services/DeleteAlias.ts";
import { MergeProducts } from "../services/MergeProducts.ts";
import { DeleteProducts } from "../services/DeleteProducts.ts";
import { RejectAlias } from "../services/RejectAlias.ts";
import { UpdateProduct } from "../services/UpdateProduct.ts";
import { DeleteProductsDialog } from "./DeleteProducts.ts";
import { MergeProductsDialog } from "./MergeProducts.ts";
import { ProductCards, ProductStats } from "./product-cards.ts";
import { EditProductDialog } from "./ProductForm.ts";
import { ProductHero } from "./product-hero.ts";
import { ProductPageDefinition, ProductPageMessage } from "./product-page.ts";
import type { ProductPageState } from "./product-page.ts";
import { PurchaseRow, PurchasesHeader } from "./purchases-table.ts";

const ProductMenu = ProductPageDefinition.fragment((h) => {
  const archived = Option.exists(
    AsyncResult.value(h.queries.product),
    (product) => product.archived,
  );

  const picks = new Map<string, typeof ProductPageMessage.Type>([
    ["merge", ProductPageMessage.OpenedDialog({ dialog: "merging" })],
    ["archive", ProductPageMessage.ClickedArchive({ archived: !archived })],
    ["delete", ProductPageMessage.OpenedDialog({ dialog: "deleting" })],
  ]);

  return Menu(h, {
    key: "product-actions",
    align: "end",
    disabled: !isLoaded(h.queries.product),
    groups: [
      {
        id: "product",
        items: [
          { value: "merge", label: "Merge into another product…", icon: Merge },
          { value: "archive", label: archived ? "Unarchive" : "Archive", icon: Archive },
        ],
      },
      {
        id: "delete",
        separated: true,
        items: [{ value: "delete", label: "Delete product…", icon: Trash2, danger: true }],
      },
    ],
    onPick: (value) => picks.get(value),
    trigger: (trigger) =>
      trigger({
        element: Button(h, { size: "icon", variant: "ghost" })
          .attr("aria-label", "Product actions")
          .children(Icon(h, Ellipsis)),
      }),
  });
});

interface Purchases {
  readonly product: Product & { readonly children: readonly Product[] };
  readonly points: readonly PricePoint[];
  readonly ranged: readonly PricePoint[];
  readonly unit: Unit;
  readonly names: ReadonlyMap<string, string>;
  readonly stores: readonly StoreLike[];
  readonly model: ProductPageState;
}

const PurchasesSection = ProductPageDefinition.fragment((h, purchases: Purchases) => {
  const { model, names, points, product, ranged, stores, unit } = purchases;
  const { months, query, sort, store } = model;
  const kinds = product.children.length > 0;

  const shown = sortPurchases(
    ranged.filter(
      (point) =>
        matchesPurchase(point, query) && (store === null || point.payeeId === store.payeeId),
    ),
    sort,
  );

  return h.div.class("contents").children(
    FilterBar(h, {
      testId: "purchase-filters",
      search: "Search stores",
      query,
      onQuery: (text) => ProductPageMessage.UpdatedQuery({ query: text }),
      shown: shown.length,
      total: points.length,
      range: RangeChoice(h, {
        props: { months },
        onEmit: { Picked: (range) => ProductPageMessage.PickedRange({ months: range.months }) },
      }),
      head: PurchasesHeader(
        h,
        { sort, onSort: (key) => ProductPageMessage.ClickedSort({ key }) },
        kinds,
      ),
      filters: [
        store === null
          ? null
          : FilterChip(h, {
              label: stores.find(({ payeeId }) => payeeId === store.payeeId)?.payee ?? "No store",
              clearLabel: "Show every store",
              onClear: ProductPageMessage.ClearedStore(),
            }),
      ],
    }),
    shown.map((point) =>
      PurchaseRow(h, {
        book: h.reads.book,
        point,
        unit,
        kinds,
        kind: point.productId === product.id ? undefined : names.get(point.productId),
        onUnassign: ProductPageMessage.ClickedUnassign({ line: point.lineId }),
      }),
    ),
    isLoaded(h.queries.history) && shown.length === 0
      ? TableEmpty(
          h,
          points.length === 0
            ? "No purchases yet. Assign this product to a receipt line to start its price history."
            : "No purchase matches.",
        )
      : null,
  );
});

const Dialogs = ProductPageDefinition.fragment(
  (h, product: Product, dialog: ProductPageState["dialog"]) => {
    const closes = { Closed: () => ProductPageMessage.OpenedDialog({ dialog: null }) };

    if (dialog === null) {
      return null;
    }

    const dialogs = {
      editing: () =>
        EditProductDialog(h, {
          props: {
            product,
            categories: AsyncResult.getOrElse(h.queries.categories, () => []),
          },
          onEmit: closes,
        }),
      merging: () =>
        MergeProductsDialog(h, { props: { products: [refOf(product)] }, onEmit: closes }),
      deleting: () =>
        DeleteProductsDialog(h, {
          props: { products: [refOf(product)] },
          onEmit: { ...closes, Deleted: () => ProductPageMessage.DeletedProduct() },
        }),
    };

    return h.div.class("contents").children(dialogs[dialog]());
  },
);

const failed = Command.match(reported(ProductPageMessage.FailedWrite));

export const ProductPageNoDeps = ProductPageDefinition.make({
  init: () => ({
    dialog: null,
    store: null,
    names: null,
    months: null,
    query: "",
    sort: PURCHASE_SORT,
  }),
  update: {
    OpenedDialog: ($, { dialog }) => $.evolve({ dialog }),
    ClickedArchive: ($, { archived }) =>
      $.run(
        UpdateProduct.make({
          params: { book: $.reads.book.id, id: $.props.route.params.product },
          payload: { archived },
        }).pipe(failed),
      ),
    DeletedProduct: ($) => $.run(goToRoute(AppRoute.Products())),
    ToggledStore: ($, { store }) =>
      $.evolve({
        store: () =>
          $.model.store !== null && $.model.store.payeeId === store.payeeId ? null : store,
      }),
    ClearedStore: ($) => $.evolve({ store: null }),
    PickedNames: ($, { names }) => $.evolve({ names }),
    PickedRange: ($, { months }) => $.evolve({ months }),
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    ClickedSort: ($, { key }) =>
      $.evolve({ sort: nextSort($.model.sort, key, PURCHASE_DESCENDING) }),
    ClickedUnassign: ($, { line }) =>
      $.run(
        AssignProduct.make({
          params: { book: $.reads.book.id, line },
          payload: { productId: null },
        }).pipe(failed),
      ),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { history, product: result } = h.queries;
    const loaded = AsyncResult.value(result);

    return Page(h, {
      title: Option.match(loaded, { onNone: () => "", onSome: ({ name }) => name }),
      actions: ProductMenu(h),
      children: [
        QueryBody(h, result, (product) => {
          const { points, unit } = AsyncResult.getOrElse(history, () => ({
            points: [],
            unit: product.unit,
          }));

          const stores = AsyncResult.getOrElse(h.queries.stores, () => []);
          const summary = Option.getOrUndefined(AsyncResult.value(h.queries.summary));

          const { products: everyone } = AsyncResult.getOrElse(h.queries.everyone, () => ({
            products: [],
          }));

          const names = new Map(everyone.map(({ id, name }) => [id, name]));
          const since = model.months === null ? null : rangeStart(today(), model.months);
          const ranged = points.filter(({ date }) => since === null || date >= since);
          const advice = buyAdvice(stores, today());

          return h.div.class("contents").children(
            AsyncResult.isFailure(history)
              ? Option.match(AsyncResult.error(history), {
                  onNone: () => null,
                  onSome: (problem) =>
                    QueryFailure(h, {
                      props: { failure: describeFailure(problem), kept: isLoaded(history) },
                    }),
                })
              : null,
            InsightPanel(h).children(
              ProductHero(h, { product, points, ranged, unit, advice, summary, names }),
              ProductStats(h, summary, unit),
              ProductCards(h, {
                product,
                everyone,
                categories: AsyncResult.getOrElse(h.queries.categories, () => []),
                stores,
                best: advice?.store ?? null,
                summary,
                unit,
                model,
              }),
            ),
            PurchasesSection(h, { product, points, ranged, unit, names, stores, model }),
          );
        }),
        Option.match(loaded, {
          onNone: () => null,
          onSome: (product) => Dialogs(h, product, model.dialog),
        }),
      ],
    });
  },
});

const productLayer = Layer.mergeAll(
  AssignProduct.layer,
  CheapestStores.layer,
  CreateAlias.layer,
  DeleteAlias.layer,
  DeleteProducts.layer,
  GetProduct.layer,
  ListAliases.layer,
  ListItemCategories.layer,
  ListProducts.layer,
  MergeProducts.layer,
  PriceHistory.layer,
  ProductActivity.layer,
  ProductSummary.layer,
  RejectAlias.layer,
  UpdateProduct.layer,
);

export const ProductPage = ProductPageNoDeps.pipe(Component.provide(productLayer));
