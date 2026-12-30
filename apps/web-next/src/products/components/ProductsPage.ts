import type { ItemCategory, ProductOverview } from "@reeve/contract/catalog";
import { Layer } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component } from "effect/ui";
import { Button, buttonClass } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import {
  Archive,
  ArchiveRestore,
  ChartColumn,
  FolderTree,
  Merge,
  Plus,
} from "@reeve/ui-next/icons";
import { describeFailure } from "#api/failure";
import { reported } from "#api/reported";
import { ListCategories } from "#categories/queries/ListCategories";
import { facetCount, sameFilters } from "#components/facet-values";
import { Facets } from "#components/Facets";
import { nextSort, toggled } from "#components/insights";
import { RangeChoice } from "#components/RangeChoice";
import { DeleteSelected, SelectedCount } from "#components/selection";
import { FilterBar, FilterChip, TableEmpty } from "#components/table";
import { replaceWith } from "#navigation";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { notifyFailure } from "#toasts/services/Notify";
import {
  archiveTargets,
  boughtEarlier,
  CHANGE_SORT,
  DEFAULT_MONTHS,
  DEFAULT_SORT,
  DESCENDING_FIRST,
  productFilterGroups,
  productTable,
} from "../products.ts";
import type { ProductTable, ProductView } from "../products.ts";
import { ListAliases } from "../queries/ListAliases.ts";
import { ListItemCategories } from "../queries/ListItemCategories.ts";
import { ListProducts } from "../queries/ListProducts.ts";
import { ListUnassignedLines } from "../queries/ListUnassignedLines.ts";
import { ProductActivity } from "../queries/ProductActivity.ts";
import { SuggestProducts } from "../queries/SuggestProducts.ts";
import { ProductRequestSchema, refOf } from "../request.ts";
import { AssignProduct } from "../services/AssignProduct.ts";
import { CreateItemCategory } from "../services/CreateItemCategory.ts";
import { CreateProduct } from "../services/CreateProduct.ts";
import { DeleteItemCategory } from "../services/DeleteItemCategory.ts";
import { MergeProducts } from "../services/MergeProducts.ts";
import { MoveItemCategory } from "../services/MoveItemCategory.ts";
import { ChangeProducts } from "../services/ChangeProducts.ts";
import { DeleteProducts } from "../services/DeleteProducts.ts";
import { RejectAlias } from "../services/RejectAlias.ts";
import { UpdateItemCategory } from "../services/UpdateItemCategory.ts";
import { ProductDialogs } from "./ProductDialogs.ts";
import { ProductInsights } from "./product-insights.ts";
import { ProductsPageDefinition, ProductsPageMessage } from "./products-page.ts";
import type { ProductsModel } from "./products-page.ts";
import { ProductRow, ProductsHeader } from "./products-table.ts";
import { UnassignedLines } from "./UnassignedLines.ts";

const Actions = ProductsPageDefinition.fragment((h) => {
  const disabled = !isLoaded(h.queries.overview);

  return h.div.class("contents").children(
    h.a
      .class(buttonClass({ variant: "ghost" }))
      .attrs({
        href: AppRoute.ReportItems.href(),
        "aria-label": "Item spending",
        title: "Item spending",
      })
      .children(Icon(h, ChartColumn), h.span.class("max-md:hidden").children("Item spending")),
    Button(h, { variant: "ghost", disabled })
      .attrs({ "aria-label": "Item categories", title: "Item categories" })
      .on(
        "click",
        ProductsPageMessage.Requested({ request: ProductRequestSchema.ManagingCategories() }),
      )
      .children(Icon(h, FolderTree), h.span.class("max-md:hidden").children("Item categories")),
    Button(h, { variant: "ghost", disabled })
      .attrs({ "aria-label": "New product", title: "New product" })
      .on("click", ProductsPageMessage.Requested({ request: ProductRequestSchema.Creating() }))
      .children(Icon(h, Plus), h.span.class("max-md:hidden").children("New product")),
  );
});

interface Shown {
  readonly model: ProductsModel;
  readonly overview: ProductOverview;
  readonly categories: readonly ItemCategory[];
  readonly table: ProductTable;
}

const Selection = ProductsPageDefinition.fragment((h, { model, table }: Shown) => {
  const chosen = new Set(model.chosen);
  const selected = table.rows.flatMap(({ row }) => (chosen.has(row.id) ? [row] : []));
  const products = selected.map(refOf);
  const toArchive = archiveTargets(selected, true).map(({ id }) => id);
  const toRestore = archiveTargets(selected, false).map(({ id }) => id);

  return products.length === 0
    ? null
    : h.div
        .key("selection")
        .class("contents")
        .children(
          SelectedCount(h, products.length),
          products.length > 1
            ? Button(h, { variant: "ghost" })
                .on(
                  "click",
                  ProductsPageMessage.Requested({
                    request: ProductRequestSchema.Merging({ products }),
                  }),
                )
                .children(Icon(h, Merge), "Merge…")
            : null,
          Button(h, { variant: "ghost" })
            .on(
              "click",
              ProductsPageMessage.Requested({
                request: ProductRequestSchema.Categorizing({ products }),
              }),
            )
            .children(Icon(h, FolderTree), "Category…"),
          toArchive.length > 0
            ? Button(h, { variant: "ghost" })
                .on(
                  "click",
                  ProductsPageMessage.ClickedArchiveSelected({ ids: toArchive, archived: true }),
                )
                .children(Icon(h, Archive), "Archive")
            : null,
          toRestore.length > 0
            ? Button(h, { variant: "ghost" })
                .on(
                  "click",
                  ProductsPageMessage.ClickedArchiveSelected({ ids: toRestore, archived: false }),
                )
                .children(Icon(h, ArchiveRestore), "Unarchive")
            : null,
          DeleteSelected(
            h,
            ProductsPageMessage.Requested({ request: ProductRequestSchema.Deleting({ products }) }),
          ),
        );
});

const emptyText = (narrowed: boolean, products: number) => {
  if (narrowed) {
    return "No product matches.";
  }

  return products === 0
    ? "Products are the things receipts name. Assign one to a receipt line to start its price history."
    : "No product was bought in this range.";
};

const Table = ProductsPageDefinition.fragment((h, shown: Shown) => {
  const { categories, model, overview, table } = shown;
  const { products } = overview;
  const { filters, months, query, sort } = model;
  const moved = h.props.route.search.tab === "changes";
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const chosen = new Set(model.chosen);
  const narrowed = query.trim() !== "" || facetCount(filters) > 0 || moved;
  const earlier = narrowed || months === null ? 0 : boughtEarlier(products);

  return h.div.class("contents").children(
    FilterBar(h, {
      testId: "product-filters",
      search: "Search products",
      query,
      onQuery: (text) => ProductsPageMessage.UpdatedQuery({ query: text }),
      shown: table.matched,
      total: products.length,
      range: RangeChoice(h, {
        props: { months },
        onEmit: { Picked: (range) => ProductsPageMessage.PickedRange({ months: range.months }) },
      }),
      head: ProductsHeader(h, {
        sort,
        onSort: (key) => ProductsPageMessage.ClickedSort({ key }),
      }),
      filters: [
        Facets(h, {
          props: { groups: productFilterGroups(products, categories), value: filters },
          onEmit: {
            Changed: ({ value }) => ProductsPageMessage.ChangedFilters({ filters: value }),
          },
        }),
        moved
          ? FilterChip(h, {
              label: "Prices that moved",
              clearLabel: "Show all products",
              onClear: ProductsPageMessage.SelectedView({ view: null }),
            })
          : null,
        Selection(h, shown),
      ],
    }),
    table.rows.map((entry) => {
      const { id, itemCategoryId } = entry.row;

      return ProductRow(h, {
        book: h.reads.book,
        entry,
        category: itemCategoryId === null ? undefined : names.get(itemCategoryId),
        selected: chosen.has(id),
        onSelect: ProductsPageMessage.ToggledProduct({ id }),
        onFold: ProductsPageMessage.ToggledKinds({ id }),
        onArchive: ProductsPageMessage.ClickedArchive({ id, archived: !entry.row.archived }),
        onRequest: (request) => ProductsPageMessage.Requested({ request }),
      });
    }),
    table.rows.length === 0 ? TableEmpty(h, emptyText(narrowed, products.length)) : null,
    earlier > 0
      ? h.div.class("flex items-center justify-center gap-3 p-4").children(
          h.span
            .class("text-xs text-muted-foreground tabular-nums")
            .children(`${earlier} more bought before this range`),
          Button(h, { variant: "outline" })
            .on("click", ProductsPageMessage.PickedRange({ months: null }))
            .children("Show all time"),
        )
      : null,
  );
});

const isChangeSort = ({ key, descending }: ProductsModel["sort"]) =>
  key === CHANGE_SORT.key && descending === CHANGE_SORT.descending;

const viewRoute = (view: ProductView) =>
  replaceWith(view === null ? AppRoute.Products() : AppRoute.Products({ search: { tab: view } }));

const toggle = (ids: readonly string[], id: string) => [...toggled(new Set(ids), id)];

export const ProductsPageNoDeps = ProductsPageDefinition.make({
  init: ({ props }) => ({
    months: DEFAULT_MONTHS,
    sort: props.route.search.tab === "changes" ? CHANGE_SORT : DEFAULT_SORT,
    query: "",
    filters: {},
    chosen: [],
    unfolded: [],
    compareTo: "average" as const,
    namedOnly: false,
    request: null,
  }),
  update: ($, message) => {
    const tab = $.props.route.search.tab ?? null;
    const failed = Command.match(reported(ProductsPageMessage.FailedWrite));

    return ProductsPageMessage.match(message, {
      Requested: ({ request }) => $.evolve({ request }),
      ClosedRequest: () => $.evolve({ request: null }),
      Categorized: () => $.evolve({ request: null, chosen: [] }),
      SelectedView: ({ view }) => {
        if (view === "changes") {
          return $.evolve({ namedOnly: false, sort: CHANGE_SORT, filters: {}, query: "" }).run(
            viewRoute(view),
          );
        }

        return $.evolve({
          namedOnly: false,
          sort: isChangeSort($.model.sort) ? DEFAULT_SORT : $.model.sort,
        }).run(viewRoute(view));
      },
      ClickedCheck: ({ named }) => {
        const active = tab === "unassigned" && $.model.namedOnly === named;

        return $.evolve({ namedOnly: !active && named }).run(
          viewRoute(active ? null : "unassigned"),
        );
      },
      PickedCheckFilters: ({ filters }) => {
        const active = tab !== "unassigned" && sameFilters($.model.filters, filters);

        return $.evolve({ query: "", filters: () => (active ? {} : filters) }).run(viewRoute(null));
      },
      ClearedNamed: () => $.evolve({ namedOnly: false }),
      ClickedProduct: ({ name }) => {
        const next = $.evolve({ query: $.model.query === name ? "" : name });

        return tab === null ? next : next.run(viewRoute(null));
      },
      PickedFilters: ({ filters }) => {
        const next = $.evolve({ filters: () => filters });

        return tab === null ? next : next.run(viewRoute(null));
      },
      ChangedFilters: ({ filters }) => $.evolve({ filters: () => filters }),
      UpdatedQuery: ({ query }) => $.evolve({ query }),
      PickedRange: ({ months }) => $.evolve({ months }),
      PickedCompare: ({ compareTo }) => $.evolve({ compareTo }),
      ClickedSort: ({ key }) => $.evolve({ sort: nextSort($.model.sort, key, DESCENDING_FIRST) }),
      ToggledProduct: ({ id }) => $.evolve({ chosen: toggle($.model.chosen, id) }),
      ToggledKinds: ({ id }) => $.evolve({ unfolded: toggle($.model.unfolded, id) }),
      ClickedArchive: ({ archived, id }) =>
        $.run(
          ChangeProducts.make({
            book: $.reads.book.id,
            ids: [id],
            change: { archived },
          }).pipe(failed),
        ),
      ClickedArchiveSelected: ({ archived, ids }) =>
        $.run(
          ChangeProducts.make({ book: $.reads.book.id, ids, change: { archived } }).pipe(
            Command.match({
              onSuccess: () => ProductsPageMessage.ArchivedSelected(),
              onFailure: (problem) => ProductsPageMessage.FailedWrite(describeFailure(problem)),
            }),
          ),
        ),
      ArchivedSelected: () => $.evolve({ chosen: [] }),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, model) => {
    const { request } = model;
    const categories = AsyncResult.getOrElse(h.queries.categories, () => []);
    const { tab } = h.props.route.search;

    return Page(h, {
      title: "Products",
      actions: Actions(h),
      children: [
        QueryBody(h, h.queries.overview, (overview) => {
          const table = productTable(overview.products, {
            query: model.query,
            filters: model.filters,
            categories,
            sort: model.sort,
            open: new Set(model.unfolded),
            ranged: model.months !== null,
            moved: tab === "changes",
          });

          return h.div.class("contents").children(
            overview.products.length > 0 || overview.attention.unassigned > 0
              ? ProductInsights(h, { model, overview })
              : null,
            tab === "unassigned"
              ? UnassignedLines(h, {
                  props: { namedOnly: model.namedOnly },
                  onEmit: {
                    ClearedNamed: () => ProductsPageMessage.ClearedNamed(),
                    Left: () => ProductsPageMessage.SelectedView({ view: null }),
                  },
                })
              : Table(h, { model, overview, categories, table }),
          );
        }),
        request === null
          ? null
          : ProductDialogs(h, request, {
              onClose: ProductsPageMessage.ClosedRequest(),
              onDeleted: ProductsPageMessage.ClosedRequest(),
              onCategorized: ProductsPageMessage.Categorized(),
            }),
      ],
    });
  },
});

const productsLayer = Layer.mergeAll(
  AssignProduct.layer,
  ChangeProducts.layer,
  CreateItemCategory.layer,
  CreateProduct.layer,
  DeleteItemCategory.layer,
  DeleteProducts.layer,
  ListAliases.layer,
  ListCategories.layer,
  ListItemCategories.layer,
  ListProducts.layer,
  ListUnassignedLines.layer,
  MergeProducts.layer,
  MoveItemCategory.layer,
  ProductActivity.layer,
  RejectAlias.layer,
  SuggestProducts.layer,
  UpdateItemCategory.layer,
);

export const ProductsPage = ProductsPageNoDeps.pipe(Component.provide(productsLayer));
