import type { ItemCategory, PricePoint, Product, ProductDetail } from "@reeve/contract/catalog";
import { today } from "@reeve/contract/rules";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command } from "effect/ui";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Archive, Ellipsis, Merge, Pencil, Trash2 } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { writeAt } from "#api/book-data";
import { AssignProduct, UpdateProduct } from "#api/operations";
import { nextSort, rangeStart } from "#components/insights";
import { FilterChip, TableEmpty, TableToolbar } from "#components/table";
import { goToRoute } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import {
  buyAdvice,
  pricedDays,
  PURCHASE_DESCENDING,
  PURCHASE_SORT,
  sortPurchases,
  storeSlots,
} from "../prices.ts";
import type { StoreSlots } from "../prices.ts";
import { ProductEditSchema, productPane, refOf } from "../request.ts";
import { DeleteProductsDialog } from "./DeleteProducts.ts";
import { MergeProductsDialog } from "./MergeProducts.ts";
import { ProductEditor } from "./ProductEditor.ts";
import { ProductPageDefinition, ProductPageMessage } from "./product-page.ts";
import type { ProductPageState } from "./product-page.ts";
import { BoughtOnce, PriceChart, ProductFacts, ProductPrice } from "./product-price.ts";
import { ProductSide } from "./product-side.ts";
import { PurchaseRow, PurchasesHeader } from "./purchases-table.ts";

const Actions = ProductPageDefinition.fragment((h) => {
  const loaded = AsyncResult.value(h.queries.product);
  const archived = Option.exists(loaded, (product) => product.archived);

  const picks = new Map<string, typeof ProductPageMessage.Type>([
    ["merge", ProductPageMessage.OpenedDialog({ dialog: "merging" })],
    ["archive", ProductPageMessage.ClickedArchive({ archived: !archived })],
    ["delete", ProductPageMessage.OpenedDialog({ dialog: "deleting" })],
  ]);

  return h.div.class("contents").children(
    Option.match(loaded, {
      onNone: () => null,
      onSome: (product) =>
        Button(h, { variant: "ghost" })
          .attrs({ "aria-label": "Edit product", title: "Edit product" })
          .on("click", ProductPageMessage.ClickedEdit({ product }))
          .children(Icon(h, Pencil), h.span.class("max-md:hidden").children("Edit")),
    }),
    Menu(h, {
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
    }),
  );
});

interface Purchases {
  readonly product: ProductDetail;
  readonly ranged: readonly PricePoint[];
  readonly model: ProductPageState;
  readonly slots: StoreSlots;
}

const PurchasesSection = ProductPageDefinition.fragment(
  (h, { model, product, ranged, slots }: Purchases) => {
    const { stores, unit } = product;
    const { sort, store } = model;
    const kinds = product.kinds.length > 0;
    const shown = sortPurchases(
      ranged.filter((point) => store === null || point.payeeId === store.payeeId),
      sort,
    );

    return h.section
      .class("@container")
      .attr("aria-label", "Purchases")
      .children(
        h.div.class("sticky top-(--sticky-top) z-20 bg-background").children(
          store === null
            ? null
            : TableToolbar(h).children(
                FilterChip(h, {
                  label:
                    stores.find(({ payeeId }) => payeeId === store.payeeId)?.payee ?? "No store",
                  clearLabel: "Show every store",
                  onClear: ProductPageMessage.ClearedStore(),
                }),
                h.span
                  .class("ms-auto text-xs text-muted-foreground tabular-nums")
                  .children(`${shown.length} of ${product.history.length}`),
              ),
          PurchasesHeader(
            h,
            { sort, onSort: (key) => ProductPageMessage.ClickedSort({ key }) },
            { kinds, unit },
          ),
        ),
        shown.map((point) =>
          PurchaseRow(h, {
            book: h.reads.book,
            point,
            unit,
            kinds,
            slots,
            kind: point.productId === product.id ? undefined : point.product,
            onUnassign: ProductPageMessage.ClickedUnassign({ line: point.lineId }),
          }),
        ),
        shown.length === 0 ? TableEmpty(h, "No purchase in this range.") : null,
      );
  },
);

interface DocumentOptions {
  readonly product: ProductDetail;
  readonly model: ProductPageState;
  readonly categories: readonly ItemCategory[];
}

const Document = ProductPageDefinition.fragment(
  (h, { categories, model, product }: DocumentOptions) => {
    const { products: everyone } = AsyncResult.getOrElse(h.queries.everyone, () => ({
      products: [],
    }));
    const { history, stores, unit } = product;
    const { months } = model;
    const since = months === null ? null : rangeStart(today(), months);
    const ranged = history.filter(({ date }) => since === null || date >= since);
    const advice = buyAdvice(stores, today());
    const slots = storeSlots(history);
    const days = pricedDays(history);
    return h.div
      .class("flex flex-1 flex-col @4xl:grid @4xl:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]")
      .children(
        h.div
          .class("contents @4xl:block @4xl:min-w-0")
          .children(
            h.div
              .class("order-1")
              .children(
                ProductPrice(h, { product, advice }),
                ProductFacts(h, product),
                days > 1 ? PriceChart(h, { ranged, months, unit, advice, slots }) : null,
                days === 1 ? BoughtOnce(h, history.length) : null,
              ),
            history.length === 0
              ? null
              : h.div
                  .class("order-3 min-w-0")
                  .children(PurchasesSection(h, { product, ranged, model, slots })),
          ),
        h.div
          .class("order-2 min-w-0 @4xl:border-s")
          .children(ProductSide(h, { product, everyone, categories, slots, model })),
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
    months: null,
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
    PickedRange: ($, { months }) => $.evolve({ months }),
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
      width: "window",
      actions: Actions(h),
      children: [
        QueryBody(h, result, (product) => Document(h, { product, model, categories })),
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
