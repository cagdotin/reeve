import { RECEIPT_CHECKS, RECEIPT_SORTS } from "@reeve/contract/catalog";
import type { ReceiptCheck, ReceiptOverview, ReceiptSort } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { chosen, facetCount, FacetValueSchema } from "#components/facet-values";
import type { FacetGroup } from "#components/facet-values";
import { customSpan, nextSort, rangeStart } from "#components/insights";
import type { CustomDates } from "#components/insights";

export const DEFAULT_MONTHS = null;

export const PAGE_SIZE = 50;

export const NO_STORE = "none";

const DESCENDING_FIRST: ReadonlySet<ReceiptSort> = new Set(["date", "lines", "total"]);

export const ReceiptSortKeySchema = Schema.Literals(RECEIPT_SORTS);

export const ReceiptListSchema = Schema.Struct({
  months: Schema.NullOr(Schema.Finite),
  custom: Schema.NullOr(Schema.Struct({ from: Schema.String, to: Schema.String })),
  query: Schema.String,
  filters: FacetValueSchema,
  check: Schema.NullOr(Schema.Literals(RECEIPT_CHECKS)),
  sort: Schema.Struct({ key: ReceiptSortKeySchema, descending: Schema.Boolean }),
  limit: Schema.Finite,
});

export type ReceiptList = typeof ReceiptListSchema.Type;

export const OPENING: ReceiptList = {
  months: DEFAULT_MONTHS,
  custom: null,
  query: "",
  filters: {},
  check: null,
  sort: { key: "date", descending: true },
  limit: PAGE_SIZE,
};

export const spanOf = (
  { custom, months }: Pick<ReceiptList, "custom" | "months">,
  today: string,
) =>
  custom === null
    ? { since: months === null ? undefined : rangeStart(today, months), until: undefined }
    : customSpan(custom);

export const narrowBy = (list: ReceiptList, change: Partial<ReceiptList>): ReceiptList => ({
  ...list,
  ...change,
  limit: PAGE_SIZE,
});

export const inRange = (list: ReceiptList, months: number | null) =>
  narrowBy(list, { months, custom: null });

export const inCustomRange = (list: ReceiptList, custom: CustomDates) => narrowBy(list, { custom });

export const customFrom = (list: ReceiptList, today: string) => {
  const { since, until } = spanOf(list, today);
  return inCustomRange(list, { from: since ?? "", to: until ?? today });
};

export const toggleCheck = (list: ReceiptList, check: ReceiptCheck) =>
  narrowBy(inRange(list, null), {
    query: "",
    filters: {},
    check: list.check === check ? null : check,
  });

export const storesOf = ({ filters }: Pick<ReceiptList, "filters">) =>
  chosen(filters, "store") ?? [];

export const toggleStore = (list: ReceiptList, id: string | null) => {
  const store = id ?? NO_STORE;
  const stores = storesOf(list);
  return narrowBy(list, {
    filters: { ...list.filters, store: stores.length === 1 && stores[0] === store ? [] : [store] },
  });
};

export const sortBy = (list: ReceiptList, key: ReceiptSort) =>
  narrowBy(list, { sort: nextSort(list.sort, key, DESCENDING_FIRST) });

export const CHECK_NAMES: Record<ReceiptCheck, string> = {
  off: "Doesn't add up",
  no_lines: "No lines",
  no_payment: "No payment",
  payment_found: "Payment to confirm",
  uncategorized_lines: "Lines to categorize",
  unapplied: "Ready to apply",
  possible_duplicate: "Possible duplicates",
  line_mismatch: "Line differs from price",
  old: "Old and unfinished",
};

export const STATUS_GROUP: FacetGroup = {
  id: "missing",
  label: "Status",
  options: [
    { value: "unbalanced", label: "Doesn't add up" },
    { value: "unmatched", label: "No payment" },
    { value: "uncategorized", label: "Lines to categorize" },
    { value: "unapplied", label: "Ready to apply" },
  ],
};

export const storeGroup = (
  choices: ReceiptOverview["storeChoices"],
  anyWithoutStore: boolean,
): FacetGroup => ({
  id: "store",
  label: "Store",
  options: [
    ...choices.map((each) => ({ value: each.id, label: each.name })),
    ...(anyWithoutStore ? [{ value: NO_STORE, label: "No store" }] : []),
  ],
});

const datesOf = (list: ReceiptList, today: string) => {
  if (list.query.trim() !== "") {
    return {};
  }
  const { since, until } = spanOf(list, today);
  return {
    ...(since !== undefined && { from: since }),
    ...(until !== undefined && { to: until }),
  };
};

export const listInput = (list: ReceiptList, today: string) => {
  const missing = new Set(chosen(list.filters, "missing"));
  const stores = storesOf(list);
  const payeeIds = stores.filter((each) => each !== NO_STORE);
  const { check, limit, sort } = list;
  const query = list.query.trim();
  return {
    ...(query !== "" && { query }),
    ...(payeeIds.length !== 0 && { payeeIds }),
    ...(stores.includes(NO_STORE) && { noStore: true }),
    ...datesOf(list, today),
    ...(missing.has("unbalanced") && { unbalanced: true }),
    ...(missing.has("unmatched") && { unmatched: true }),
    ...(missing.has("uncategorized") && { uncategorized: true }),
    ...(missing.has("unapplied") && { unapplied: true }),
    ...(check !== null && { check }),
    sort: sort.key,
    descending: sort.descending,
    limit,
  };
};

const isRanged = ({ custom, months }: ReceiptList) =>
  custom === null ? months !== null : custom.from !== "" || custom.to !== "";

export const searchesPastRange = (list: ReceiptList) => list.query.trim() !== "" && isRanged(list);

const isNarrowed = ({ check, filters, query }: ReceiptList) =>
  query.trim() !== "" || facetCount(filters) > 0 || check !== null;

interface EmptyTable {
  readonly text: string;
  readonly offerAllTime: boolean;
}

export const emptyTable = (list: ReceiptList, anyReceipts: boolean): EmptyTable => {
  if (!anyReceipts) {
    return {
      text: "Receipts itemize what a transaction bought. Add one here, or let an agent add them with the receipts operations.",
      offerAllTime: false,
    };
  }
  if (searchesPastRange(list)) {
    return { text: "No receipt matches, in all time.", offerAllTime: false };
  }
  if (!isRanged(list)) {
    return { text: "No receipt matches.", offerAllTime: false };
  }
  return {
    text: isNarrowed(list) ? "No receipt matches in this range." : "No receipt in this range.",
    offerAllTime: true,
  };
};
