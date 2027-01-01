import type { ItemCategory, ProductActivity, ProductOverview } from "@reeve/contract/catalog";
import { normalizeText } from "@reeve/contract/receipts";
import { chosen } from "#components/facet-values";
import type { FacetValue } from "#components/facet-values";
import type { Sort } from "#components/insights";
import { byName, facetGroups, flags, passesFacets, sortRows } from "#components/rows";
import type { Facet } from "#components/rows";
import type { PRODUCT_TABS } from "#routes";

export const ALL_PRODUCTS = 500;

export const DEFAULT_MONTHS = 3;

const RANKED = 5;

export const PRODUCT_SORTS = [
  "name",
  "category",
  "price",
  "change",
  "purchases",
  "spent",
  "last",
] as const;

export type ProductSortKey = (typeof PRODUCT_SORTS)[number];

export type ProductView = (typeof PRODUCT_TABS)[number] | null;

export const listsLines = (view: ProductView) => view === "unassigned" || view === "named";

export type ProductSort = Sort<ProductSortKey>;

const DEFAULT_SORT: ProductSort = { key: "spent", descending: true };

const CHANGE_SORT: ProductSort = { key: "change", descending: true };

export const sortOf = (
  { sort }: { readonly sort: ProductSort | null },
  view: ProductView,
): ProductSort => sort ?? (view === "changes" ? CHANGE_SORT : DEFAULT_SORT);

export const DESCENDING_FIRST: ReadonlySet<ProductSortKey> = new Set([
  "price",
  "change",
  "purchases",
  "spent",
  "last",
]);

export const latestPrice = (row: ProductActivity) => row.prices.at(-1)?.price ?? null;

const cellsWith = (names: ReadonlyMap<string, string>) => ({
  name: ({ name }: ProductActivity) => name,
  category: ({ itemCategoryId }: ProductActivity) => names.get(itemCategoryId ?? "") ?? null,
  price: latestPrice,
  change: ({ change }: ProductActivity) => change?.changePct ?? null,
  purchases: ({ rollup }: ProductActivity) => rollup.purchases,
  spent: ({ rollup }: ProductActivity) => rollup.spent,
  last: ({ rollup }: ProductActivity) => rollup.lastBought,
});

export const sortProducts = (
  rows: readonly ProductActivity[],
  sort: ProductSort,
  categoryNames: ReadonlyMap<string, string> = new Map(),
) => sortRows(rows, sort, cellsWith(categoryNames), byName);

const NO_CATEGORY = "none";

export const categorySubtree = (
  categories: readonly ItemCategory[],
  id: string,
): ReadonlySet<string> => {
  const ids = new Set([id]);
  for (const category of categories) {
    if (category.parentId !== null && ids.has(category.parentId)) {
      ids.add(category.id);
    }
  }
  return ids;
};

const facetsOf = (categories: readonly ItemCategory[]): readonly Facet<ProductActivity>[] => [
  {
    id: "category",
    label: "Item category",
    options: (rows) => {
      const countIn = (id: string | null) =>
        rows.filter(({ itemCategoryId }) => itemCategoryId === id).length;
      const none = countIn(null);
      return [
        ...categories.map(({ depth, id, name }) => ({
          value: id,
          label: name,
          depth,
          count: countIn(id),
        })),
        ...(none === 0 ? [] : [{ value: NO_CATEGORY, label: "No item category", count: none }]),
      ];
    },
    holds: ({ itemCategoryId }, id) =>
      id === NO_CATEGORY
        ? itemCategoryId === null
        : itemCategoryId !== null && categorySubtree(categories, id).has(itemCategoryId),
  },
  flags("price", "Price", [
    {
      value: "dearer",
      label: "Got dearer",
      holds: (row) => (row.change?.changePct ?? 0) > 0,
    },
    {
      value: "cheaper",
      label: "Got cheaper",
      holds: (row) => (row.change?.changePct ?? 0) < 0,
    },
    {
      value: "unmeasured",
      label: "Has lines with no unit price",
      holds: (row) => row.unmeasured > 0,
    },
  ]),
  flags("status", "Status", [
    {
      value: "uncategorized",
      label: "No item category",
      holds: (row) => row.itemCategoryId === null && row.totalPurchases > 0,
    },
    {
      value: "duplicate",
      label: "Likely duplicate",
      holds: (row) => row.duplicates.length > 0,
    },
    {
      value: "never",
      label: "Never bought",
      holds: (row) => row.rollup.totalPurchases === 0,
    },
    { value: "archived", label: "Archived", holds: (row) => row.archived },
  ]),
];

export const productFilterGroups = (
  rows: readonly ProductActivity[],
  categories: readonly ItemCategory[],
) => facetGroups(facetsOf(categories), rows);

export const passesFilters = (
  row: ProductActivity,
  filters: FacetValue,
  categories: readonly ItemCategory[],
) => passesFacets(facetsOf(categories), row, filters);

export const matchesSearch = (row: ProductActivity, query: string) => {
  const q = normalizeText(query);
  return (
    q === "" || normalizeText(row.name).includes(q) || row.aliases.some((key) => key.includes(q))
  );
};

const showsArchived = (filters: FacetValue) =>
  chosen(filters, "status")?.includes("archived") === true;

export interface TableRow {
  readonly row: ProductActivity;
  readonly depth: number;
  readonly folds: boolean;
  readonly open: boolean;
  readonly context: boolean;
}

export interface ProductTable {
  readonly rows: readonly TableRow[];
  readonly matched: number;
}

export const productTable = (
  all: readonly ProductActivity[],
  options: {
    readonly query: string;
    readonly filters: FacetValue;
    readonly categories: readonly ItemCategory[];
    readonly sort: ProductSort;
    readonly open: ReadonlySet<string>;
    readonly ranged: boolean;
    readonly moved?: boolean;
  },
): ProductTable => {
  const { query, filters, categories, sort, open, ranged, moved = false } = options;
  const narrowed =
    query.trim() !== "" || Object.values(filters).some((each) => each.length > 0) || moved;
  const archivedToo = showsArchived(filters);
  const names = new Map(categories.map((each) => [each.id, each.name]));
  const ids = new Set(all.map((row) => row.id));
  const kinds = Map.groupBy(all, (row) =>
    row.parentId !== null && ids.has(row.parentId) ? row.parentId : "",
  );
  const passes = (row: ProductActivity) =>
    (archivedToo || !row.archived) &&
    (!moved || row.change !== null) &&
    passesFilters(row, filters, categories) &&
    matchesSearch(row, query) &&
    (narrowed || !ranged || row.rollup.purchases > 0);
  const shows = new Map<string, boolean>();
  const visible = (row: ProductActivity): boolean => {
    const known = shows.get(row.id);
    if (known !== undefined) {
      return known;
    }
    const own = passes(row);
    const result = (kinds.get(row.id) ?? []).map(visible).some(Boolean) || own;
    shows.set(row.id, result);
    return result;
  };
  const rows: TableRow[] = [];
  let matched = 0;
  const visit = (level: readonly ProductActivity[], depth: number) => {
    for (const row of sortProducts(level.filter(visible), sort, names)) {
      const under = (kinds.get(row.id) ?? []).filter(visible);
      const isOpen = under.length > 0 && (open.has(row.id) || narrowed);
      rows.push({
        row,
        depth,
        folds: under.length > 0 && !narrowed,
        open: isOpen,
        context: !passes(row),
      });
      if (isOpen) {
        visit(under, depth + 1);
      }
    }
  };
  visit(kinds.get("") ?? [], 0);
  for (const row of all) {
    if (passes(row)) {
      matched += 1;
    }
  }
  return { rows, matched };
};

export const topProducts = (rows: readonly ProductActivity[]) => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const hasActiveAbove = (row: ProductActivity) => {
    const seen = new Set([row.id]);
    for (
      let at = row.parentId === null ? undefined : byId.get(row.parentId);
      at !== undefined && !seen.has(at.id);
      at = at.parentId === null ? undefined : byId.get(at.parentId)
    ) {
      if (!at.archived) {
        return true;
      }
      seen.add(at.id);
    }
    return false;
  };

  return rows
    .filter((row) => !row.archived && row.rollup.spent > 0 && !hasActiveAbove(row))
    .toSorted((a, b) => b.rollup.spent - a.rollup.spent || byName(a, b))
    .slice(0, RANKED);
};

export const boughtEarlier = (rows: readonly ProductActivity[]) =>
  rows.filter((row) => !row.archived && row.rollup.totalPurchases > 0 && row.rollup.purchases === 0)
    .length;

export const archiveTargets = <Row extends { readonly archived: boolean }>(
  rows: readonly Row[],
  archive: boolean,
) => rows.filter((row) => row.archived !== archive);

export const topCategories = (categories: ProductOverview["categories"]) =>
  categories.filter((each) => each.spent > 0).slice(0, RANKED);

export const CATEGORY_FILTER = (id: string | null): FacetValue => ({
  category: [id ?? NO_CATEGORY],
});

export interface ProductCheck {
  readonly id: string;
  readonly count: number;
  readonly open: string;
  readonly title?: string;
  readonly view: ProductView;
  readonly filters: FacetValue;
}

export const attentionItems = (attention: ProductOverview["attention"]): ProductCheck[] => [
  {
    id: "unassigned",
    open: attention.unassigned === 1 ? "line without a product" : "lines without a product",
    count: attention.unassigned,
    view: "unassigned",
    filters: {},
  },
  {
    id: "named",
    open:
      attention.named === 1 ? "of them matches a name or alias" : "of them match a name or alias",
    title:
      "The line's text is exactly a product's name or alias for its store: one click assigns it.",
    count: attention.named,
    view: "named",
    filters: {},
  },
  {
    id: "uncategorized",
    open:
      attention.uncategorized === 1
        ? "bought with no item category"
        : "bought with no item category",
    title: "Their spending lands in “No item category”.",
    count: attention.uncategorized,
    view: null,
    filters: { status: ["uncategorized"] },
  },
  {
    id: "duplicates",
    open: attention.duplicates === 1 ? "likely duplicate" : "likely duplicates",
    title:
      "Products with the same name, or an alias that names both. An alias naming two products fills in neither.",
    count: attention.duplicates,
    view: null,
    filters: { status: ["duplicate"] },
  },
  {
    id: "unmeasured",
    open:
      attention.unmeasured === 1
        ? "with lines that have no unit price"
        : "with lines that have no unit price",
    title:
      "A line counted in pieces needs the product's size, and a line in another kind of unit cannot be compared.",
    count: attention.unmeasured,
    view: null,
    filters: { price: ["unmeasured"] },
  },
];
