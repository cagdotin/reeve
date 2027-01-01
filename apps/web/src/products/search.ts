import { chosen, withFacet } from "#components/facet-values";
import type { FacetValue } from "#components/facet-values";
import { monthsIn, rangeOf } from "#components/insights";
import { AppRoute } from "#routes";
import { DEFAULT_MONTHS } from "./products.ts";
import type { ProductView } from "./products.ts";

export type ProductsSearch = ReturnType<typeof AppRoute.Products>["search"];

export interface ProductsFilter {
  readonly months: number | null;
  readonly filters: FacetValue;
  readonly view: ProductView;
}

const FACETS = ["category", "price", "status"] as const;

export const filterFrom = ({ range, tab, ...facets }: ProductsSearch): ProductsFilter => {
  let filters: FacetValue = {};
  for (const facet of FACETS) {
    filters = withFacet(filters, facet, facets[facet] ?? []);
  }
  return { months: monthsIn(range, DEFAULT_MONTHS), filters, view: tab ?? null };
};

export const productsAt = ({ filters, months, view }: ProductsFilter) =>
  AppRoute.Products({
    search: {
      tab: view ?? undefined,
      range: rangeOf(months, DEFAULT_MONTHS),
      category: chosen(filters, "category"),
      price: chosen(filters, "price"),
      status: chosen(filters, "status"),
    },
  });
