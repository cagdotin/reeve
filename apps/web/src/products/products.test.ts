import type { ItemCategory, ProductActivity } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import {
  archiveTargets,
  attentionItems,
  boughtEarlier,
  categorySubtree,
  matchesSearch,
  passesFilters,
  productFilterGroups,
  productTable,
  sortProducts,
  topCategories,
  topProducts,
  sortOf,
} from "./products.ts";

const product = (name: string, fields: Partial<ProductActivity> = {}): ProductActivity => ({
  id: name,
  name,
  parentId: null,
  itemCategoryId: null,
  unit: "piece",
  size: null,
  sizeUnit: null,
  archived: false,
  kinds: 0,
  spent: 0,
  previousSpent: 0,
  purchases: 0,
  totalPurchases: 0,
  rollup: { spent: 0, previousSpent: 0, purchases: 0, totalPurchases: 0, lastBought: null },
  prices: [],
  change: null,
  unmeasured: 0,
  duplicates: [],
  aliases: [],
  rejectedAliases: 0,
  ...fields,
});

const rollup = (spent: number, fields: Partial<ProductActivity["rollup"]> = {}) => ({
  spent,
  previousSpent: 0,
  purchases: spent > 0 ? 1 : 0,
  totalPurchases: spent > 0 ? 1 : 0,
  lastBought: null,
  ...fields,
});

const bought = (spent: number, purchases = 1, lastBought = "2026-10-01") => ({
  spent,
  purchases,
  totalPurchases: purchases,
  rollup: { spent, previousSpent: 0, purchases, totalPurchases: purchases, lastBought },
});

const category = (id: string, parentId: string | null = null, depth = 0): ItemCategory => ({
  id,
  name: id,
  parentId,
  budgetCategoryId: null,
  effectiveBudgetCategoryId: null,
  hidden: false,
  sortOrder: 0,
  depth,
});

const table = (
  rows: readonly ProductActivity[],
  options: Partial<Parameters<typeof productTable>[1]> = {},
) =>
  productTable(rows, {
    query: "",
    filters: {},
    categories: [],
    sort: sortOf({ sort: null }, null),
    open: new Set(),
    ranged: true,
    ...options,
  });

const namesIn = (result: ReturnType<typeof table>) => result.rows.map((each) => each.row.name);

describe("productTable", () => {
  const milk = product("Milk", bought(300, 3));
  const oat = product("Oat", { parentId: "Milk", ...bought(100) });
  const soy = product("Soy", { parentId: "Milk" });
  const rice = product("Rice", bought(200));
  const old = product("Old", {
    totalPurchases: 2,
    rollup: { ...product("x").rollup, totalPurchases: 2 },
  });
  const rows = [milk, oat, soy, rice, old];
  it("shows what was bought in the range, folded, spent first", () => {
    const result = table(rows);
    expect(namesIn(result)).toEqual(["Milk", "Rice"]);
    expect(result.rows[0]).toMatchObject({ folds: true, open: false, depth: 0 });
  });

  it("unfolds a product's kinds bought in the range, a level in", () => {
    const result = table(rows, { open: new Set(["Milk"]) });
    expect(namesIn(result)).toEqual(["Milk", "Oat", "Rice"]);
    expect(result.rows[1]).toMatchObject({ depth: 1, folds: false });
  });

  it("shows all of them over all time, except archived", () => {
    const gone = product("Gone", { archived: true, ...bought(5) });
    const result = table([...rows, gone], { ranged: false, open: new Set(["Milk"]) });
    expect(namesIn(result)).toContain("Soy");
    expect(namesIn(result)).toContain("Old");
    expect(namesIn(result)).not.toContain("Gone");
  });

  it("shows archived ones when asked for them", () => {
    const gone = product("Gone", { archived: true, ...bought(5) });
    expect(namesIn(table([...rows, gone], { filters: { status: ["archived"] } }))).toEqual([
      "Gone",
    ]);
  });

  it("a search reaches outside the range and keeps a matching kind under its parent", () => {
    expect(namesIn(table(rows, { query: "old" }))).toEqual(["Old"]);
    const result = table(rows, { query: "soy" });
    expect(namesIn(result)).toEqual(["Milk", "Soy"]);
    expect(result.rows[0]).toMatchObject({ context: true, open: true });
    expect(result.matched).toBe(1);
  });

  it("narrows to products whose price moved", () => {
    const moved = product("Moved", {
      ...bought(1),
      change: { before: 100, latest: 110, changePct: 10, date: "2026-10-01", payee: null },
    });
    expect(namesIn(table([...rows, moved], { moved: true }))).toEqual(["Moved"]);
  });
  it("counts only matches: a fold or a parent for context does not add one", () => {
    expect(table(rows).matched).toBe(3);
  });
});

describe("sortProducts", () => {
  it("puts nothing to show last, whichever way", () => {
    const a = product("A", { prices: [{ date: "2026-01-01", price: 5 }] });
    const b = product("B");
    const c = product("C", { prices: [{ date: "2026-01-01", price: 9 }] });
    const up = sortProducts([a, b, c], { key: "price", descending: false });
    const down = sortProducts([a, b, c], { key: "price", descending: true });
    expect(up.map((row) => row.name)).toEqual(["A", "C", "B"]);
    expect(down.map((row) => row.name)).toEqual(["C", "A", "B"]);
  });

  it("sorts by category name, by change, and by rolled-up spending", () => {
    const names = new Map([
      ["x", "Zed"],
      ["y", "Alpha"],
    ]);
    const rows = [product("A", { itemCategoryId: "x" }), product("B", { itemCategoryId: "y" })];
    expect(sortProducts(rows, { key: "category", descending: false }, names)[0]?.name).toBe("B");
    const parent = product("P", { spent: 1, rollup: { ...product("x").rollup, spent: 90 } });
    const other = product("Q", { spent: 50, rollup: { ...product("x").rollup, spent: 50 } });
    expect(sortProducts([other, parent], { key: "spent", descending: true })[0]?.name).toBe("P");
  });
});

describe("filters", () => {
  const categories = [category("Food"), category("Dairy", "Food", 1), category("Home")];
  it("a category takes in those under it", () => {
    expect([...categorySubtree(categories, "Food")]).toEqual(["Food", "Dairy"]);
    const row = product("Milk", { itemCategoryId: "Dairy" });
    expect(passesFilters(row, { category: ["Food"] }, categories)).toBe(true);
    expect(passesFilters(row, { category: ["Home"] }, categories)).toBe(false);
    expect(passesFilters(row, { category: ["none"] }, categories)).toBe(false);
    expect(passesFilters(product("Bare"), { category: ["none"] }, categories)).toBe(true);
  });

  it("price and status need any chosen value within, and all across", () => {
    const dearer = product("A", {
      change: { before: 1, latest: 2, changePct: 100, date: "2026-01-01", payee: null },
    });
    expect(passesFilters(dearer, { price: ["dearer"] }, [])).toBe(true);
    expect(passesFilters(dearer, { price: ["cheaper"] }, [])).toBe(false);
    expect(passesFilters(dearer, { price: ["cheaper", "dearer"] }, [])).toBe(true);
    expect(passesFilters(dearer, { price: ["dearer"], status: ["duplicate"] }, [])).toBe(false);
  });

  it("offers only options some product has, and categories as a tree", () => {
    const groups = productFilterGroups(
      [product("Milk", { itemCategoryId: "Dairy", ...bought(1) }), product("Bare", bought(1))],
      categories,
    );
    expect(groups.map((group) => group.id)).toEqual(["category", "status"]);
    expect(groups[0]?.options.find((each) => each.value === "Dairy")).toMatchObject({
      count: 1,
      depth: 1,
    });
    expect(groups[0]?.options.at(-1)).toMatchObject({ value: "none", count: 1 });
    expect(groups[1]?.options.map((each) => each.value)).toEqual(["uncategorized"]);
  });
});

describe("top lists", () => {
  it("ranks products with their kinds in, once, without archived ones", () => {
    const rows = [
      product("Milk", { rollup: { ...product("x").rollup, spent: 90 } }),
      product("Oat", { parentId: "Milk", rollup: { ...product("x").rollup, spent: 60 } }),
      product("Rice", { rollup: { ...product("x").rollup, spent: 70 } }),
      product("Gone", { archived: true, rollup: { ...product("x").rollup, spent: 500 } }),
      product("Unbought"),
    ];
    expect(topProducts(rows).map((row) => row.name)).toEqual(["Milk", "Rice"]);
  });

  it("leaves categories spending nothing out", () => {
    const row = { id: "a", name: "A", spent: 5, previousSpent: 0, lines: 1 };
    expect(topCategories([row, { ...row, id: "b", spent: -1 }])).toEqual([row]);
  });
});

describe("attentionItems", () => {
  it("says where each check leads", () => {
    const items = attentionItems({
      unassigned: 4,
      named: 1,
      uncategorized: 2,
      duplicates: 0,
      unmeasured: 1,
    });

    expect(items.find((each) => each.id === "unassigned")).toMatchObject({
      count: 4,
      view: "unassigned",
    });
    expect(items.find((each) => each.id === "named")?.open).toBe("of them matches a name or alias");
    expect(items.find((each) => each.id === "uncategorized")?.filters).toEqual({
      status: ["uncategorized"],
    });
    expect(items.find((each) => each.id === "duplicates")?.count).toBe(0);
  });
});

describe("finding and ranking", () => {
  it("finds a product by an alias", () => {
    const milk = product("Milk", { aliases: ["hmilch 1l"] });
    expect(matchesSearch(milk, "hmilch")).toBe(true);
    expect(matchesSearch(milk, "HMILCH 1L")).toBe(true);
    expect(matchesSearch(milk, "oat")).toBe(false);
    expect(matchesSearch(milk, "mil")).toBe(true);
  });

  it("ranks an active kind whose parent is archived, once", () => {
    const rows = [
      product("Old", { id: "old", archived: true, rollup: rollup(500) }),
      product("New", { id: "new", parentId: "old", rollup: rollup(500) }),
      product("Top", { id: "top", rollup: rollup(100) }),
      product("Gone", { id: "gone", parentId: "top", archived: true, rollup: rollup(40) }),
      product("Under", { id: "under", parentId: "gone", rollup: rollup(40) }),
    ];
    expect(topProducts(rows).map((row) => row.name)).toEqual(["New", "Top"]);
  });

  it("counts those hidden by the range even when a parent bought nothing itself", () => {
    const rows = [
      product("Parent", { id: "p", rollup: rollup(100, { purchases: 1, totalPurchases: 1 }) }),
      product("Kind", {
        id: "k",
        parentId: "p",
        totalPurchases: 1,
        rollup: rollup(100, { purchases: 1, totalPurchases: 1 }),
      }),
      product("Earlier", {
        id: "e",
        totalPurchases: 2,
        rollup: rollup(0, { purchases: 0, totalPurchases: 2 }),
      }),
      product("Gone", {
        id: "g",
        archived: true,
        totalPurchases: 2,
        rollup: rollup(0, { purchases: 0, totalPurchases: 2 }),
      }),
    ];
    expect(boughtEarlier(rows)).toBe(1);
  });

  it("archives only the active and unarchives only the archived", () => {
    const rows = [product("A", { id: "a" }), product("B", { id: "b", archived: true })];
    expect(archiveTargets(rows, true).map((row) => row.id)).toEqual(["a"]);
    expect(archiveTargets(rows, false).map((row) => row.id)).toEqual(["b"]);
  });
});
