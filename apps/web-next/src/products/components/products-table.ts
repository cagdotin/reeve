import type { Book } from "@reeve/contract";
import type { ProductActivity } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { Sparkline } from "@reeve/ui-next/charts/sparkline";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import {
  Archive,
  ChevronRight,
  FolderTree,
  Merge,
  PackageOpen,
  Trash2,
} from "@reeve/ui-next/icons";
import { HelpCard } from "@reeve/ui-next/preview-card";
import { day, money } from "#books/format";
import { RowMenu, SortHeader, TableHeader, TableRow } from "#components/table";
import { UNIT_LABELS } from "#receipts/measures";
import { AppRoute } from "#routes";
import { priceText } from "../prices.ts";
import { latestPrice } from "../products.ts";
import type { ProductSort, ProductSortKey, TableRow as ProductEntry } from "../products.ts";
import { ProductRequestSchema, refOf } from "../request.ts";
import type { ProductRequest } from "../request.ts";
import { PriceChange, UnitPrice } from "./price-text.ts";

const SELECT = "flex w-4 shrink-0";

const NAME = "flex min-w-0 flex-1 items-center gap-1";

const CATEGORY = "w-28 shrink-0 truncate @max-3xl:hidden";

const SPARK = "flex w-14 shrink-0 justify-end @max-xl:hidden";

const PRICE = "flex w-24 shrink-0 justify-end truncate";

const CHANGE = "flex w-12 shrink-0 justify-end";

const COUNT = "flex w-10 shrink-0 justify-end tabular-nums @max-3xl:hidden";

const SPENT = "flex w-20 shrink-0 justify-end tabular-nums @max-lg:hidden";

const LAST = "flex w-22 shrink-0 justify-end tabular-nums @max-3xl:hidden";

const OPTIONS = "flex w-6 shrink-0 justify-center";

const QUIET = "text-muted-foreground";

export interface ProductsHeaderOptions<M> {
  readonly sort: ProductSort;
  readonly onSort: (key: ProductSortKey) => M;
}

export const ProductsHeader = <M>(h: Html.H<M>, shared: ProductsHeaderOptions<M>) => {
  const last = { ...shared, end: true };

  return TableHeader(h).children(
    h.span.class(SELECT),
    h.span
      .class(cn(NAME, "ps-6"))
      .children(SortHeader(h, { ...shared, column: "name", label: "Product" })),
    h.span.class(CATEGORY).children(
      SortHeader(h, {
        ...shared,
        column: "category",
        label: "Category",
        title: "Item category",
      }),
    ),
    h.span.class(SPARK),
    h.span.class(PRICE).children(
      SortHeader(h, {
        ...last,
        column: "price",
        label: "Latest",
        title: "Latest price per unit",
      }),
    ),
    h.span.class(CHANGE).children(
      SortHeader(h, {
        ...last,
        column: "change",
        label: "Move",
        title: "How the latest price moved",
      }),
    ),
    h.span.class(COUNT).children(
      SortHeader(h, {
        ...last,
        column: "purchases",
        label: "Lines",
        title: "Purchases in the range",
      }),
    ),
    h.span.class(cn(SPENT, "items-center gap-1")).children(
      HelpCard(h, {
        key: "spent",
        label: "Spent: what this counts",
        title: "Spent",
        body: [
          "What these lines took of what their receipts paid, with each receipt's tax and discounts spread over its lines, as the Item spending report does.",
          "A product with kinds counts them too. Its kinds' rows show their part, so nothing counts twice.",
        ],
      }),
      SortHeader(h, { ...last, column: "spent", label: "Spent", title: "Spent in the range" }),
    ),
    h.span
      .class(LAST)
      .children(SortHeader(h, { ...last, column: "last", label: "Last", title: "Last bought" })),
    h.span.class(OPTIONS),
  );
};

const changeTitle = (book: Book, { change, kinds, unit }: ProductActivity) => {
  if (change !== null) {
    const price = (amount: number) => priceText(amount, unit, (each) => money(book, each));

    return `${price(change.before)} before, ${price(change.latest)} at ${change.payee ?? "no store"} on ${day(book, change.date)}`;
  }

  return kinds > 0
    ? "A product with kinds shows only its own purchases moving: a mix of kinds is not a price change"
    : undefined;
};

export interface ProductRowOptions<M> {
  readonly book: Book;
  readonly entry: ProductEntry;
  readonly category: string | undefined;
  readonly selected: boolean;
  readonly onSelect: M;
  readonly onFold: M;
  readonly onArchive: M;
  readonly onRequest: (request: ProductRequest) => M;
}

const STEP_REM = 1.25;

const productHref = (product: string) => AppRoute.Product.href({ params: { product } });

const RowName = <M>(
  h: Html.H<M>,
  { entry: { depth, folds, open, row }, onFold }: ProductRowOptions<M>,
) =>
  h.span
    .class(NAME)
    .style({ paddingInlineStart: depth > 0 && `${depth * STEP_REM}rem` })
    .children(
      folds
        ? h.button
            .class(
              "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
            )
            .attrs({
              type: "button",
              "aria-expanded": `${open}`,
              "aria-label": `${open ? "Hide" : "Show"} the kinds of ${row.name}`,
            })
            .on("click", onFold)
            .children(
              Icon(h, ChevronRight, cn("size-3.5 transition-transform", open && "rotate-90")),
            )
        : h.span.class("w-5 shrink-0"),
      h.a
        .class(
          cn(
            "min-w-0 truncate outline-none hover:underline focus-visible:underline",
            row.archived && QUIET,
          ),
        )
        .attrs({ href: productHref(row.id), title: row.name })
        .children(row.name),
      row.size !== null && row.sizeUnit !== null
        ? h.span
            .class("shrink-0 text-xs text-muted-foreground @max-xl:hidden")
            .children(`${row.size} ${UNIT_LABELS[row.sizeUnit]}`)
        : null,
      row.archived
        ? h.span.class("shrink-0 text-xs text-muted-foreground").children("Archived")
        : null,
    );

export const ProductRow = <M>(h: Html.H<M>, options: ProductRowOptions<M>) => {
  const { book, category, entry, onRequest, selected } = options;
  const { context, row } = entry;
  const { change, name, rollup, unit, unmeasured } = row;
  const price = latestPrice(row);
  const products = [refOf(row)];

  const picks = new Map([
    ["category", onRequest(ProductRequestSchema.Categorizing({ products }))],
    ["merge", onRequest(ProductRequestSchema.Merging({ products }))],
    ["archive", options.onArchive],
    ["delete", onRequest(ProductRequestSchema.Deleting({ products }))],
  ]);

  return TableRow(h, {
    key: row.id,
    class: cn(selected && "bg-accent/60", context && QUIET),
    children: [
      h.span.class(SELECT).children(
        Checkbox(h, {
          key: `select-${row.id}`,
          label: `Select ${name}`,
          checked: selected,
          onToggle: () => options.onSelect,
        }),
      ),
      RowName(h, options),
      h.span
        .class(cn(CATEGORY, QUIET))
        .attr("title", category)
        .children(category ?? ""),
      h.span.class(SPARK).children(
        Sparkline(
          h,
          row.prices.map((each) => each.price),
        ),
      ),
      h.span
        .class(PRICE)
        .attr(
          "title",
          unmeasured > 0
            ? `${unmeasured} of its lines cannot be measured per its unit, so they are left out`
            : undefined,
        )
        .children(price === null ? null : UnitPrice(h, book, price, unit)),
      h.span
        .class(CHANGE, "text-xs")
        .attr("title", changeTitle(book, row))
        .children(change === null ? null : PriceChange(h, change.changePct)),
      h.span
        .class(cn(COUNT, QUIET))
        .children(rollup.purchases === 0 ? "" : String(rollup.purchases)),
      h.span
        .class(SPENT)
        .attr(
          "title",
          row.kinds === 0
            ? undefined
            : `${money(book, row.spent)} itself, ${money(book, rollup.spent - row.spent)} in its kinds`,
        )
        .children(rollup.spent === 0 ? "" : money(book, rollup.spent)),
      h.span
        .class(cn(LAST, QUIET))
        .children(rollup.lastBought === null ? "" : day(book, rollup.lastBought)),
      h.span.class(OPTIONS).children(
        RowMenu(h, {
          key: `menu-${row.id}`,
          label: `${name} options`,
          groups: [
            {
              id: "product",
              items: [
                { value: "open", label: "Open", icon: PackageOpen, href: productHref(row.id) },
                { value: "category", label: "Set item category…", icon: FolderTree },
                { value: "merge", label: "Merge into…", icon: Merge },
                {
                  value: "archive",
                  label: row.archived ? "Unarchive" : "Archive",
                  icon: Archive,
                },
              ],
            },
            {
              id: "delete",
              separated: true,
              items: [{ value: "delete", label: "Delete…", icon: Trash2, danger: true }],
            },
          ],
          onPick: (value) => picks.get(value),
        }),
      ),
    ],
  });
};
