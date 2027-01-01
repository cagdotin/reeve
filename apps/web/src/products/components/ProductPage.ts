import type { PricePoint, Product, ProductDetail } from "@reeve/contract/catalog";
import { today } from "@reeve/contract/rules";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command } from "effect/ui";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Archive, Ellipsis, Merge, Trash2 } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { writeAt } from "#api/book-data";
import { AssignProduct, UpdateProduct } from "#api/operations";
import { InsightPanel } from "#components/insight-card";
import { nextSort, rangeStart } from "#components/insights";
import { RangeChoice } from "#components/RangeChoice";
import { FilterBar, FilterChip, TableEmpty } from "#components/table";
import { goToRoute } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import {
  buyAdvice,
  matchesPurchase,
  PURCHASE_DESCENDING,
  PURCHASE_SORT,
  sortPurchases,
} from "../prices.ts";
import { ProductEditSchema, productPane, refOf } from "../request.ts";
import { DeleteProductsDialog } from "./DeleteProducts.ts";
import { MergeProductsDialog } from "./MergeProducts.ts";
import { ProductCards, ProductStats } from "./product-cards.ts";
import { ProductEditor } from "./ProductEditor.ts";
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
  readonly product: ProductDetail;
  readonly ranged: readonly PricePoint[];
  readonly model: ProductPageState;
}

const PurchasesSection = ProductPageDefinition.fragment(
  (h, { model, product, ranged }: Purchases) => {
    const { history, stores, unit } = product;
    const { months, query, sort, store } = model;
    const kinds = product.kinds.length > 0;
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
        total: history.length,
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
          kind: point.productId === product.id ? undefined : point.product,
          onUnassign: ProductPageMessage.ClickedUnassign({ line: point.lineId }),
        }),
      ),
      shown.length === 0
        ? TableEmpty(
            h,
            history.length === 0
              ? "No purchases yet. Assign this product to a receipt line to start its price history."
              : "No purchase matches.",
          )
        : null,
    );
  },
);

const Dialogs = ProductPageDefinition.fragment(
  (h, product: Product, dialog: ProductPageState["dialog"]) => {
    const closes = { Closed: () => ProductPageMessage.OpenedDialog({ dialog: null }) };
    if (dialog === null) {
      return null;
    }
    const dialogs = {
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

export const ProductPage = ProductPageDefinition.make({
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
    ClickedEdit: ($, { product }) =>
      $.send(Pane, productPane.open(ProductEditSchema.Editing({ product }))),
    ClickedArchive: ($, { archived }) =>
      $.run(
        UpdateProduct.make(writeAt($.reads.book, $.props.route.params.product, { archived })).pipe(
          Command.asNoop,
        ),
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
        }).pipe(Command.asNoop),
      ),
  },
  view: (h, model) => {
    const { product: result } = h.queries;
    const loaded = AsyncResult.value(result);
    const categories = AsyncResult.getOrElse(h.queries.categories, () => []);
    const request = productPane.shown(h.reads.pane);
    return Page(h, {
      title: Option.match(loaded, { onNone: () => "", onSome: ({ name }) => name }),
      actions: ProductMenu(h),
      children: [
        QueryBody(h, result, (product) => {
          const { products: everyone } = AsyncResult.getOrElse(h.queries.everyone, () => ({
            products: [],
          }));
          const since = model.months === null ? null : rangeStart(today(), model.months);
          const ranged = product.history.filter(({ date }) => since === null || date >= since);
          const advice = buyAdvice(product.stores, today());
          return h.div.class("contents").children(
            InsightPanel(h).children(
              ProductHero(h, { product, ranged, advice }),
              ProductStats(h, product),
              ProductCards(h, {
                product,
                everyone,
                categories,
                best: advice?.store ?? null,
                model,
              }),
            ),
            PurchasesSection(h, { product, ranged, model }),
          );
        }),
        Option.match(loaded, {
          onNone: () => null,
          onSome: (product) => Dialogs(h, product, model.dialog),
        }),
        request?._tag === "Editing"
          ? ProductEditor(h, {
              key: `edit:${h.reads.pane.opened}`,
              props: { product: request.product, categories },
            })
          : null,
      ],
    });
  },
});
