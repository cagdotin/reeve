import { RECEIPT_CHECKS, RECEIPT_SORTS } from "@reeve/contract/catalog";
import type { ReceiptCheck, ReceiptOverview, ReceiptSort } from "@reeve/contract/catalog";
import type { ReceiptStage } from "@reeve/contract/receipts";
import { daysInMonth } from "@reeve/contract/rules";
import { format, parseISO } from "date-fns";
import { Schema } from "effect";
import { chosen, facetCount, FacetValueSchema } from "#components/facet-values";
import type { FacetGroup } from "#components/facet-values";
import { customSpan, nextSort, rangeStart } from "#components/insights";
import type { CustomDates } from "#components/insights";
import { RECEIPT_STAGE_FILTERS } from "#routes";
import { STEPS } from "./progress.ts";

export const DEFAULT_MONTHS = 3;

export const PAGE_SIZE = 50;

export const NO_STORE = "none";

const NO_CATEGORY = "none";

const DESCENDING_FIRST: ReadonlySet<ReceiptSort> = new Set(["date", "lines", "total"]);

const StageSchema = Schema.Literals(RECEIPT_STAGE_FILTERS);

const FocusSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("stage"), stage: StageSchema }),
  Schema.Struct({ kind: Schema.Literal("check"), check: Schema.Literals(RECEIPT_CHECKS) }),
]);

type ReceiptFocus = typeof FocusSchema.Type;

export const ReceiptSortKeySchema = Schema.Literals(RECEIPT_SORTS);

export const ReceiptListSchema = Schema.Struct({
  months: Schema.NullOr(Schema.Finite),
  custom: Schema.NullOr(Schema.Struct({ from: Schema.String, to: Schema.String })),
  query: Schema.String,
  filters: FacetValueSchema,
  focus: Schema.NullOr(FocusSchema),
  category: Schema.NullOr(Schema.String),
  month: Schema.NullOr(Schema.String),
  sort: Schema.Struct({ key: ReceiptSortKeySchema, descending: Schema.Boolean }),
  limit: Schema.Finite,
});

export type ReceiptList = typeof ReceiptListSchema.Type;

export const OPENING: ReceiptList = {
  months: DEFAULT_MONTHS,
  custom: null,
  query: "",
  filters: {},
  focus: null,
  category: null,
  month: null,
  sort: { key: "date", descending: true },
  limit: PAGE_SIZE,
};

export const sameFocus = (a: ReceiptFocus | null, b: ReceiptFocus | null) => {
  if (a === null || b === null) {
    return a === b;
  }
  if (a.kind === "stage") {
    return b.kind === "stage" && a.stage === b.stage;
  }
  return b.kind === "check" && a.check === b.check;
};

export const stageIs = (focus: ReceiptFocus | null, stage: ReceiptStage | "unfinished") =>
  sameFocus(focus, { kind: "stage", stage });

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
  narrowBy(list, { months, custom: null, month: null });

export const inCustomRange = (list: ReceiptList, custom: CustomDates) =>
  narrowBy(list, { custom, month: null });

export const customFrom = (list: ReceiptList, today: string) => {
  const { since, until } = spanOf(list, today);
  return inCustomRange(list, { from: since ?? "", to: until ?? today });
};

const toggleFocus = (list: ReceiptList, focus: ReceiptFocus) =>
  narrowBy(list, { focus: sameFocus(list.focus, focus) ? null : focus });

export const toggleStage = (list: ReceiptList, stage: ReceiptStage) =>
  toggleFocus(list, { kind: "stage", stage });

export const toggleUnfinished = (list: ReceiptList) =>
  toggleFocus(inRange(list, null), { kind: "stage", stage: "unfinished" });

export const toggleCheck = (list: ReceiptList, check: ReceiptCheck) =>
  toggleFocus(
    { ...inRange(list, null), query: "", category: null, filters: {} },
    { kind: "check", check },
  );

export const storesOf = ({ filters }: Pick<ReceiptList, "filters">) =>
  chosen(filters, "store") ?? [];

export const toggleStore = (list: ReceiptList, id: string | null) => {
  const store = id ?? NO_STORE;
  const stores = storesOf(list);
  return narrowBy(list, {
    filters: { ...list.filters, store: stores.length === 1 && stores[0] === store ? [] : [store] },
  });
};

export const categoryKey = (id: string | null) => id ?? NO_CATEGORY;

export const toggleCategory = (list: ReceiptList, id: string | null) =>
  narrowBy(list, { category: list.category === categoryKey(id) ? null : categoryKey(id) });

export const categoryName = (
  category: string,
  categories: readonly { readonly id: string; readonly name: string }[],
) =>
  category === NO_CATEGORY
    ? "No item category"
    : (categories.find(({ id }) => id === category)?.name ?? "One item category");

export const toggleMonth = (list: ReceiptList, month: string) =>
  narrowBy(list, { month: list.month === month ? null : month });

export const sortBy = (list: ReceiptList, key: ReceiptSort) =>
  narrowBy(list, { sort: nextSort(list.sort, key, DESCENDING_FIRST) });

const CHECK_NAMES: Record<ReceiptCheck, string> = {
  off: "Doesn't add up",
  no_lines: "No lines",
  no_payment: "No payment",
  uncategorized_lines: "Lines to categorize",
  unapplied: "Not applied",
  possible_duplicate: "Possible duplicates",
  line_mismatch: "Line differs from price",
  old: "Old and unfinished",
};

export const focusName = (focus: ReceiptFocus) => {
  if (focus.kind === "check") {
    return CHECK_NAMES[focus.check];
  }
  if (focus.stage === "unfinished") {
    return "Still to finish";
  }
  if (focus.stage === "finished") {
    return "Finished";
  }
  const words = STEPS.find((step) => step.stage === focus.stage)?.waiting ?? focus.stage;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const MISSING_GROUP: FacetGroup = {
  id: "missing",
  label: "Status",
  options: [
    { value: "unbalanced", label: "Unbalanced" },
    { value: "unmatched", label: "Unmatched" },
    { value: "uncategorized", label: "Uncategorized" },
    { value: "unapplied", label: "Matched, not applied" },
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

export const monthLabel = (month: string) => format(parseISO(`${month}-01`), "MMMM yyyy");

export const shortMonth = (month: string) => format(parseISO(`${month}-01`), "MMM");

export const monthDays = (month: string) => ({
  from: `${month}-01`,
  to: `${month}-${String(daysInMonth(month)).padStart(2, "0")}`,
});

const datesOf = (list: ReceiptList, today: string) => {
  if (list.month !== null) {
    return monthDays(list.month);
  }
  if (list.query.trim() !== "") {
    return {};
  }
  const { since, until } = spanOf(list, today);
  return {
    ...(since !== undefined && { from: since }),
    ...(until !== undefined && { to: until }),
  };
};

const categoryInput = (category: string | null) => {
  if (category === null) {
    return {};
  }
  return category === NO_CATEGORY ? { noItemCategory: true } : { itemCategoryId: category };
};

export const listInput = (list: ReceiptList, today: string) => {
  const missing = new Set(chosen(list.filters, "missing"));
  const stores = storesOf(list);
  const payeeIds = stores.filter((each) => each !== NO_STORE);
  const { category, focus, limit, sort } = list;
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
    ...(focus?.kind === "stage" && { stage: focus.stage }),
    ...(focus?.kind === "check" && { check: focus.check }),
    ...categoryInput(category),
    sort: sort.key,
    descending: sort.descending,
    limit,
  };
};

const isRanged = ({ custom, months }: ReceiptList) =>
  custom === null ? months !== null : custom.from !== "" || custom.to !== "";

export const searchesPastRange = (list: ReceiptList) =>
  list.query.trim() !== "" && isRanged(list) && list.month === null;

const isNarrowed = ({ category, filters, focus, month, query }: ReceiptList) =>
  query.trim() !== "" ||
  facetCount(filters) > 0 ||
  focus !== null ||
  category !== null ||
  month !== null;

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
  if (list.month !== null) {
    return { text: `No receipt matches in ${monthLabel(list.month)}.`, offerAllTime: true };
  }
  if (list.query.trim() !== "") {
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
