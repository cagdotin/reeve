import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { AppRoute } from "#routes";
import { sortOf } from "./products.ts";
import { filterFrom, productsAt } from "./search.ts";
import type { ProductsFilter } from "./search.ts";

const PLAIN: ProductsFilter = { months: 3, filters: {}, view: null };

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
      { months: null, filters: { status: ["duplicate"], price: ["dearer"] }, view: null },
      { months: 6, filters: { category: ["c1", "none"] }, view: null },
      { months: 3, filters: {}, view: "named" },
    ] as const) {
      expect(read(AppRoute.print(productsAt(filter)))).toEqual(Option.some(filter));
    }
  });
  it("drops what does not read", () => {
    expect(read("/products?tab=nonsense&range=soon&status=7")).toEqual(Option.some(PLAIN));
    expect(read("/products?range=custom")).toEqual(Option.some(PLAIN));
  });
  it("opens moved prices by their change, the rest by spending", () => {
    expect(sortOf({ sort: null }, "changes").key).toBe("change");
    expect(sortOf({ sort: null }, null).key).toBe("spent");
    expect(sortOf({ sort: { key: "name", descending: false } }, "changes").key).toBe("name");
  });
});
