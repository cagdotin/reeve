import type { Book } from "@reeve/contract";
import type { ProductActivity } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Pressable } from "@reeve/ui/button";
import { Checkbox } from "@reeve/ui/checkbox";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { Archive, ChevronRight, FolderTree, Merge, PackageOpen, Trash2 } from "@reeve/ui/icons";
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

const SELECT = "relative z-10 flex w-4 shrink-0";

const NAME = "flex min-w-0 flex-1 items-center gap-1";

const CATEGORY = "w-40 shrink-0 truncate @max-3xl:hidden";

const LAST = "w-22 shrink-0 tabular-nums @max-2xl:hidden";

const PRICE = "flex w-40 shrink-0 items-baseline justify-end gap-2 @max-2xl:w-32";

const OPTIONS = "relative z-10 flex w-6 shrink-0 justify-center";

const QUIET = "text-muted-foreground";

interface ProductsHeaderOptions<M> {
  readonly sort: ProductSort;
  readonly onSort: (key: ProductSortKey) => M;
}

export const ProductsHeader = <M>(h: Html.H<M>, shared: ProductsHeaderOptions<M>) =>
  TableHeader(h).children(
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
    h.span.class(LAST).children(SortHeader(h, { ...shared, column: "last", label: "Last bought" })),
    h.span.class(PRICE).children(
      SortHeader(h, {
        ...shared,
        end: true,
        column: "price",
        label: "Latest price",
        title: "Latest price per unit",
      }),
    ),
    h.span.class(OPTIONS),
  );

const changeTitle = (
  book: Book,
  unit: ProductActivity["unit"],
  { before, payee }: NonNullable<ProductActivity["change"]>,
) =>
  `${priceText(before, unit, (each) => money(book, each))} the time before at ${payee ?? "no store"}`;

interface ProductRowOptions<M> {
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
  { book, entry: { depth, folds, open, row }, onFold }: ProductRowOptions<M>,
) => {
  const { archived, name, rollup, size, sizeUnit } = row;
  const note = "shrink-0 text-xs text-muted-foreground";
  return h.span
    .class(NAME)
    .style({ paddingInlineStart: depth > 0 && `${depth * STEP_REM}rem` })
    .children(
      folds
        ? Pressable(h, "icon", "relative z-10")
            .attrs({
              "aria-expanded": `${open}`,
              "aria-label": `${open ? "Hide" : "Show"} the kinds of ${name}`,
            })
            .on("click", onFold)
            .children(
              Icon(h, ChevronRight, cn("size-3.5 transition-transform", open && "rotate-90")),
            )
        : h.span.class("w-5 shrink-0"),
      h.span.class("grid min-w-0").children(
        h.span.class("flex min-w-0 items-baseline gap-2").children(
          h.a
            .class(
              cn(
                "min-w-0 truncate outline-none after:absolute after:inset-0 hover:underline focus-visible:underline",
                archived && QUIET,
              ),
            )
            .attrs({ href: productHref(row.id), title: name })
            .children(name),
          size === null || sizeUnit === null
            ? null
            : h.span.class(note, "@max-xl:hidden").children(`${size} ${UNIT_LABELS[sizeUnit]}`),
          rollup.purchases > 1 ? h.span.class(note).children(`${rollup.purchases}×`) : null,
          archived ? h.span.class(note).children("Archived") : null,
        ),
        rollup.lastBought === null
          ? null
          : h.span
              .class("truncate text-xs text-muted-foreground tabular-nums @2xl:hidden")
              .children(day(book, rollup.lastBought)),
      ),
    );
};

export const ProductRow = <M>(h: Html.H<M>, options: ProductRowOptions<M>) => {
  const { book, category, entry, onRequest, selected } = options;
  const { context, row } = entry;
  const { change, name, rollup, unit } = row;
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
    class: cn("@max-2xl:h-12", selected && "bg-accent/60", context && QUIET),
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
      h.span
        .class(cn(LAST, QUIET))
        .children(rollup.lastBought === null ? "" : day(book, rollup.lastBought)),
      h.span.class(PRICE).children(
        change === null
          ? null
          : h.a
              .class("relative z-10 text-xs")
              .attrs({
                href: productHref(row.id),
                tabindex: "-1",
                title: changeTitle(book, unit, change),
              })
              .children(PriceChange(h, change.changePct)),
        price === null ? null : UnitPrice(h, book, price, unit),
      ),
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
