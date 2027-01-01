import { CUSTOM_RANGE, monthsIn, rangeOf } from "#components/insights";
import { chosen, withFacet } from "#components/facet-values";
import { AppRoute } from "#routes";
import { DEFAULT_MONTHS } from "./list.ts";
import type { ReceiptList } from "./list.ts";

export type ReceiptsSearch = ReturnType<typeof AppRoute.Receipts>["search"];

type Held = Pick<ReceiptList, "limit" | "query" | "sort">;

const focusOf = ({ check, stage }: ReceiptsSearch): ReceiptList["focus"] => {
  if (check !== undefined) {
    return { kind: "check", check };
  }
  return stage === undefined ? null : { kind: "stage", stage };
};

export const listFrom = (search: ReceiptsSearch, { limit, query, sort }: Held): ReceiptList => ({
  months: monthsIn(search.range, DEFAULT_MONTHS),
  custom: search.range === CUSTOM_RANGE ? { from: search.from ?? "", to: search.to ?? "" } : null,
  filters: withFacet(withFacet({}, "store", search.store ?? []), "missing", search.status ?? []),
  focus: focusOf(search),
  category: search.category ?? null,
  month: search.month ?? null,
  query,
  sort,
  limit,
});

const textOf = (text: string | undefined) => (text === "" ? undefined : text);

export const searchFrom = (list: ReceiptList): ReceiptsSearch => {
  const { category, custom, filters, focus, month, months } = list;
  return {
    range: custom === null ? rangeOf(months, DEFAULT_MONTHS) : CUSTOM_RANGE,
    from: textOf(custom?.from),
    to: textOf(custom?.to),
    month: month ?? undefined,
    store: chosen(filters, "store"),
    status: chosen(filters, "missing"),
    category: category ?? undefined,
    stage: focus?.kind === "stage" ? focus.stage : undefined,
    check: focus?.kind === "check" ? focus.check : undefined,
  };
};

export const receiptsAt = (list: ReceiptList) => AppRoute.Receipts({ search: searchFrom(list) });
