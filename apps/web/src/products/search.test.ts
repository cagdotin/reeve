import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { AppRoute } from "#routes";
import { attentionItems, sortOf } from "./products.ts";
import { checkHref, filterFrom, isActiveCheck, productsAt } from "./search.ts";
import type { ProductsFilter } from "./search.ts";

const PLAIN: ProductsFilter = { months: null, filters: {}, view: null };

const printed = (filter: Partial<ProductsFilter>) =>
  decodeURIComponent(AppRoute.print(productsAt({ ...PLAIN, ...filter })));

const isProducts = AppRoute.isAnyOf(["Products"]);

const read = (address: string) =>
  Option.map(AppRoute.parse(address), (route) =>
    isProducts(route) ? filterFrom(route.search) : null,
  );

describe("the products' address", () => {
  it("is plain when nothing narrows the list", () => {
    expect(printed({ filters: { status: [] } })).toBe("/products");
    expect(read("/products")).toEqual(Option.some(PLAIN));
  });
  it("gives back the filters it was made from", () => {
    for (const filter of [
      { months: 3, filters: { status: ["duplicate"], price: ["dearer"] }, view: null },
      { months: 6, filters: { category: ["c1", "none"] }, view: null },
      { months: null, filters: {}, view: "named" },
    ] as const) {
      expect(read(AppRoute.print(productsAt(filter)))).toEqual(Option.some(filter));
    }
  });
  it("drops what does not read", () => {
    expect(read("/products?tab=nonsense&range=soon&status=7")).toEqual(Option.some(PLAIN));
    expect(read("/products?range=custom")).toEqual(Option.some(PLAIN));
  });
  it("opens moved prices by their change, the rest by the last purchase", () => {
    expect(sortOf({ sort: null }, "changes").key).toBe("change");
    expect(sortOf({ sort: null }, null).key).toBe("last");
    expect(sortOf({ sort: { key: "name", descending: false } }, "changes").key).toBe("name");
  });
  it("a warning leads to what it is about, and back to the whole list", () => {
    const counts = { unassigned: 2, named: 1, uncategorized: 1, duplicates: 0, unmeasured: 0 };
    for (const check of attentionItems(counts)) {
      const there = Option.getOrNull(read(checkHref(check, PLAIN)));
      expect(there).toEqual({ ...PLAIN, view: check.view, filters: check.filters });
      expect(isActiveCheck(check, PLAIN)).toBe(false);
      expect(isActiveCheck(check, { ...PLAIN, ...there })).toBe(true);
      expect(checkHref(check, { ...PLAIN, ...there })).toBe("/products");
    }
  });
});
