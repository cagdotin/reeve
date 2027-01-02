import type { ItemCategory, ProductOverview } from "@reeve/contract/catalog";
import { AsyncResult } from "effect/reactivity";
import { Command } from "effect/ui";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import {
  Archive,
  ArchiveRestore,
  ChartColumn,
  Ellipsis,
  FolderTree,
  Merge,
  Plus,
} from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { UpdateProducts } from "#api/operations";
import { AttentionAlerts } from "#components/attention";
import { facetCount } from "#components/facet-values";
import { Facets } from "#components/Facets";
import { nextSort, toggled } from "#components/insights";
import { RangeChoice } from "#components/RangeChoice";
import { DeleteSelected, SelectedCount } from "#components/selection";
import { FilterBar, FilterChip, TableEmpty } from "#components/table";
import { replaceWith, whileAsked } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import {
  archiveTargets,
  attentionItems,
  boughtEarlier,
  DESCENDING_FIRST,
  listsLines,
  productFilterGroups,
  productTable,
  sortOf,
} from "../products.ts";
import type { ProductTable } from "../products.ts";
import { ProductEditSchema, productPane, ProductRequestSchema, refOf } from "../request.ts";
import { checkHref, filterFrom, isActiveCheck, productsAt } from "../search.ts";
import type { ProductsFilter } from "../search.ts";
import { ProductDialogs } from "./ProductDialogs.ts";
import { ProductEditor } from "./ProductEditor.ts";
import { ProductsPageDefinition, ProductsPageMessage } from "./products-page.ts";
import type { ProductsModel } from "./products-page.ts";
import { ProductRow, ProductsHeader } from "./products-table.ts";
import { UnassignedLines } from "./UnassignedLines.ts";

const Actions = ProductsPageDefinition.fragment((h) => {
  const disabled = !isLoaded(h.queries.overview);
  return h.div.class("contents").children(
    Button(h, { variant: "ghost", disabled })
      .attrs({ "aria-label": "New product", title: "New product" })
      .on("click", ProductsPageMessage.RequestedNew())
      .children(Icon(h, Plus), h.span.class("max-md:hidden").children("New product")),
    Menu(h, {
      key: "products-actions",
      align: "end",
      disabled,
      groups: [
        {
          id: "products",
          items: [
            { value: "categories", label: "Item categories…", icon: FolderTree },
            {
              value: "spending",
              label: "Item spending",
              icon: ChartColumn,
              href: AppRoute.ReportItems.href(),
            },
          ],
        },
      ],
      onPick: (value) =>
        value === "categories"
          ? ProductsPageMessage.Requested({ request: ProductRequestSchema.ManagingCategories() })
          : undefined,
      trigger: (trigger) =>
        trigger({
          element: Button(h, { size: "icon", variant: "ghost" })
            .attr("aria-label", "More for products")
            .children(Icon(h, Ellipsis)),
        }),
    }),
  );
});

interface Shown {
  readonly model: ProductsModel;
  readonly overview: ProductOverview;
  readonly categories: readonly ItemCategory[];
  readonly table: ProductTable;
  readonly filter: ProductsFilter;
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
  const { categories, filter, model, overview, table } = shown;
  const { products } = overview;
  const { filters, months, view } = filter;
  const { query } = model;
  const moved = view === "changes";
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
        sort: sortOf(model, view),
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

const handles = ProductsPageDefinition.update(($) => $.model);

type Step = Parameters<typeof handles>[0];

const openNew = ($: Step) => $.send(Pane, productPane.open(ProductEditSchema.Creating()));

const show = ($: Step, filter: ProductsFilter, query = $.model.query) => {
  const route = productsAt(filter);
  const moves = AppRoute.print(route) !== AppRoute.print($.props.route);
  const shown = $.evolve({ query, steering: moves });
  return moves ? shown.run(replaceWith(route)) : shown;
};

const OPENED = {
  sort: null,
  query: "",
  steering: false,
  chosen: [],
  unfolded: [],
  request: null,
};

export const ProductsPage = ProductsPageDefinition.make({
  init: () => OPENED,
  subscriptions: ({ props: { route } }) =>
    whileAsked(route.search.new !== undefined, ProductsPageMessage.AskedNew()),
  onPropsChange: ({ route }, previous) =>
    AppRoute.print(route) === AppRoute.print(previous.route)
      ? undefined
      : ProductsPageMessage.ChangedAddress({
          tab: route.search.tab !== previous.route.search.tab,
        }),
  update: ($, message) => {
    const filter = filterFrom($.props.route.search);
    return ProductsPageMessage.match(message, {
      Requested: ({ request }) => $.evolve({ request }),
      ClosedRequest: () => $.evolve({ request: null }),
      Categorized: () => $.evolve({ request: null, chosen: [] }),
      RequestedNew: () => openNew($),
      AskedNew: () => {
        const { new: _asked, ...search } = $.props.route.search;
        return openNew($).run(replaceWith(AppRoute.Products({ search })));
      },
      ChangedAddress: ({ tab }) => {
        const { query, sort, steering } = $.model;
        return $.evolve({
          steering: false,
          query: steering ? query : "",
          sort: () => (tab ? null : sort),
        });
      },
      SelectedView: ({ view }) =>
        view === "changes"
          ? show($, { ...filter, view, filters: {} }, "")
          : show($, { ...filter, view }),
      ChangedFilters: ({ filters }) => show($, { ...filter, filters }),
      UpdatedQuery: ({ query }) => $.evolve({ query }),
      PickedRange: ({ months }) => show($, { ...filter, months }),
      ClickedSort: ({ key }) => {
        const sort = nextSort(sortOf($.model, filter.view), key, DESCENDING_FIRST);
        return $.evolve({ sort: () => sort });
      },
      ToggledProduct: ({ id }) => $.evolve({ chosen: toggled($.model.chosen, id) }),
      ToggledKinds: ({ id }) => $.evolve({ unfolded: toggled($.model.unfolded, id) }),
      ClickedArchive: ({ archived, id }) =>
        $.run(
          UpdateProducts.make(writeTo($.reads.book, { ids: [id], archived })).pipe(Command.asNoop),
        ),
      ClickedArchiveSelected: ({ archived, ids }) =>
        $.run(
          UpdateProducts.make(writeTo($.reads.book, { ids, archived })).pipe(
            Command.map(whenDone(() => ProductsPageMessage.ArchivedSelected())),
          ),
        ),
      ArchivedSelected: () => $.evolve({ chosen: [] }),
    });
  },
  view: (h, model) => {
    const { request } = model;
    const categories = AsyncResult.getOrElse(h.queries.categories, () => []);
    const filter = filterFrom(h.props.route.search);
    const { filters, months, view } = filter;
    const creating = productPane.shown(h.reads.pane)?._tag === "Creating";
    return Page(h, {
      title: "Products",
      width: "window",
      actions: Actions(h),
      children: [
        QueryBody(h, h.queries.overview, (overview) => {
          const table = productTable(overview.products, {
            query: model.query,
            filters,
            categories,
            sort: sortOf(model, view),
            open: new Set(model.unfolded),
            ranged: months !== null,
            moved: view === "changes",
          });

          return h.div.class("contents").children(
            AttentionAlerts(h, {
              items: attentionItems(overview.attention),
              isActive: (check) => isActiveCheck(check, filter),
              hrefOf: (check) => checkHref(check, filter),
            }),
            listsLines(view)
              ? UnassignedLines(h, {
                  props: { namedOnly: view === "named", named: overview.attention.named },
                  onEmit: {
                    PickedNamed: () => ProductsPageMessage.SelectedView({ view: "named" }),
                    ClearedNamed: () => ProductsPageMessage.SelectedView({ view: "unassigned" }),
                    Left: () => ProductsPageMessage.SelectedView({ view: null }),
                  },
                })
              : Table(h, { model, overview, categories, table, filter }),
          );
        }),
        creating
          ? ProductEditor(h, {
              key: `new:${h.reads.pane.opened}`,
              props: { product: null, categories },
            })
          : null,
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
