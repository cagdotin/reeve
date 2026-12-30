import type { Account, RegisterRow } from "@reeve/contract";
import type { Rule } from "@reeve/contract/catalog";
import { addDays, daysBetween } from "@reeve/contract/rules";
import type { Output } from "@/lib/api";
import { categoryOptions } from "./categories.ts";
import { chosen, facetCount } from "./facets.ts";
import type { FacetGroup, FacetValue } from "./facets.ts";
import { monthDays } from "./months.ts";

export type Activity = Output<"account_activity">;

export const PAGE = 200;

export const VIEWS = {
  all: { title: "All accounts", filter: {} },
  budgeted: { title: "All budget accounts", filter: { onBudget: true } },
  offbudget: { title: "All off-budget accounts", filter: { onBudget: false } },
  uncategorized: { title: "Uncategorized", filter: { uncategorized: true } },
} as const;

export type ViewName = keyof typeof VIEWS;

export const isView = (value: string): value is ViewName => value in VIEWS;

const FILTERS = ["accounts", "categories", "payees", "status"] as const;

export const CHECKS = {
  uncategorized: "Uncategorized",
  stale: "Not cleared for over 30 days",
} as const;

export type Check = keyof typeof CHECKS;

const STALE_DAYS = 30;

const isCheck = (value: unknown): value is Check => typeof value === "string" && value in CHECKS;

export type RegisterSearch = Readonly<
  Partial<Record<(typeof FILTERS)[number], readonly string[]>>
> & { readonly month?: string; readonly check?: Check };

export const filtersFrom = (source: Readonly<Record<string, unknown>>) => {
  const valid: Partial<Record<(typeof FILTERS)[number], readonly string[]>> = {};

  for (const key of FILTERS) {
    const value = source[key];

    if (!Array.isArray(value)) {
      continue;
    }

    const strings = value.filter((each): each is string => typeof each === "string");

    if (strings.length > 0) {
      valid[key] = strings;
    }
  }

  return valid;
};

export const validateRegisterSearch = (search: Record<string, unknown>): RegisterSearch => {
  const { month } = search;
  const { check } = search;

  return {
    ...filtersFrom(search),
    ...(typeof month === "string" && /^\d{4}-\d{2}$/u.test(month) ? { month } : {}),
    ...(isCheck(check) ? { check } : {}),
  };
};

export const searchFrom = (filters: FacetValue, month?: string, check?: Check): RegisterSearch => ({
  ...filtersFrom(filters),
  ...(month === undefined ? {} : { month }),
  ...(check === undefined ? {} : { check }),
});

export const isFiltered = (query: string, filters: FacetValue, month?: string, check?: Check) =>
  query.trim() !== "" || facetCount(filters) > 0 || month !== undefined || check !== undefined;

export const STATUSES = [
  { value: "uncleared", label: "Not cleared" },
  { value: "cleared", label: "Cleared" },
  { value: "reconciled", label: "Reconciled" },
] as const;

type Status = (typeof STATUSES)[number]["value"];

const isStatus = (value: string): value is Status => STATUSES.some((each) => each.value === value);

const filterInput = (filters: FacetValue) => {
  const accounts = chosen(filters, "accounts");
  const categories = chosen(filters, "categories");
  const payees = chosen(filters, "payees");
  const status = chosen(filters, "status")?.filter(isStatus);

  return {
    ...(accounts === undefined ? {} : { accounts }),
    ...(categories === undefined ? {} : { categories }),
    ...(payees === undefined ? {} : { payees }),
    ...(status === undefined ? {} : { status }),
  };
};

export const registerInput = (
  param: string,
  query: string,
  filters: FacetValue,
  month: string | undefined,
  check: Check | undefined,
  today: string,
) => {
  const days = month === undefined ? undefined : monthDays(month);
  const staleTo = addDays(today, -(STALE_DAYS + 1));

  return {
    ...(isView(param) ? VIEWS[param].filter : { account: param }),
    ...(query.trim() === "" ? {} : { query: query.trim() }),
    ...days,
    ...filterInput(filters),
    ...(check === "uncategorized" ? { uncategorized: true } : {}),
    ...(check === "stale"
      ? {
          status: ["uncleared" as const],
          to: days !== undefined && days.to < staleTo ? days.to : staleTo,
        }
      : {}),
  };
};

export const summedAccounts = (
  view: ViewName | null,
  accounts: readonly Account[],
  account?: Account,
) => {
  if (view === null) {
    return account === undefined ? [] : [account];
  }

  return accounts.filter(
    (each) =>
      !each.closed &&
      (view === "budgeted" ? each.onBudget : view === "offbudget" ? !each.onBudget : true),
  );
};

export const filterGroups = (
  accounts: readonly Account[] | undefined,
  categories: Parameters<typeof categoryOptions>[0],
): FacetGroup[] => [
  ...(accounts === undefined
    ? []
    : [
        {
          id: "accounts",
          label: "Account",
          options: accounts.map((each) => ({ value: each.id, label: each.name })),
        },
      ]),
  {
    id: "categories",
    label: "Category",
    options: categoryOptions(categories).map((each) => ({ ...each, hint: each.group })),
  },
  { id: "status", label: "Status", options: STATUSES },
];

export const isOnly = (filters: FacetValue, group: string, value: string) => {
  const values = filters[group];

  return values?.length === 1 && values[0] === value;
};

export const toggleOnly = (filters: FacetValue, group: string, value: string): FacetValue => {
  const { [group]: _, ...rest } = filters;

  return isOnly(filters, group, value) ? rest : { ...rest, [group]: [value] };
};

export type RegisterLine =
  | { readonly kind: "month"; readonly month: string; readonly rows: readonly RegisterRow[] }
  | { readonly kind: "row"; readonly row: RegisterRow };

export const withMonths = (rows: readonly RegisterRow[]): RegisterLine[] => {
  const first = rows[0]?.date.slice(0, 7);
  const several = rows.some((row) => row.date.slice(0, 7) !== first);
  const lines: RegisterLine[] = [];
  let current: RegisterRow[] = [];

  for (const row of rows) {
    const month = row.date.slice(0, 7);

    if (several && month !== current[0]?.date.slice(0, 7)) {
      current = [];
      lines.push({ kind: "month", month, rows: current });
    }

    current.push(row);
    lines.push({ kind: "row", row });
  }

  return lines;
};

export const emptyWords = (view: ViewName | null, filtered: boolean) => {
  if (filtered) {
    return "No transaction matches.";
  }

  if (view === "uncategorized") {
    return "Nothing to categorize.";
  }

  return "No transactions.";
};

export type Selection = ReadonlyMap<string, string>;

export const toggleSelected = (selection: Selection, row: RegisterRow): Selection => {
  const next = new Map(selection);

  if (!next.delete(row.transactionId)) {
    next.set(row.transactionId, row.accountId);
  }

  return next;
};

export const toggleRows = (selection: Selection, rows: readonly RegisterRow[]): Selection => {
  const next = new Map(selection);

  if (rows.every((row) => selection.has(row.transactionId))) {
    for (const row of rows) {
      next.delete(row.transactionId);
    }
  } else {
    for (const row of rows) {
      if (!next.has(row.transactionId)) {
        next.set(row.transactionId, row.accountId);
      }
    }
  }

  return next;
};

export const selectRows = (rows: readonly RegisterRow[]): Selection => {
  const next = new Map<string, string>();

  for (const row of rows) {
    if (!next.has(row.transactionId)) {
      next.set(row.transactionId, row.accountId);
    }
  }

  return next;
};

export const selectionInput = (selection: Selection) => ({
  ids: [...selection.keys()],
  accountOf: [...selection].map(([id, account]) => ({ id, account })),
});

export const activityInput = (param: string, months: number | null, month?: string) => ({
  ...(isView(param) ? VIEWS[param].filter : { account: param }),
  ...(months === null ? {} : { months }),
  ...(month === undefined ? {} : { month }),
});

const RECONCILE_AFTER_DAYS = 45;

export type AttentionAction =
  | { readonly kind: "check"; readonly check: Check }
  | { readonly kind: "status"; readonly status: "cleared" }
  | { readonly kind: "missed" };

export interface AttentionItem {
  readonly id: string;
  readonly count: number;
  readonly open: string;
  readonly done: string;
  readonly title?: string;
  readonly action: AttentionAction;
}

export const attentionItems = (
  attention: Activity["attention"],
  scope: {
    readonly view: ViewName | null;
    readonly account: Account | undefined;
    readonly today: string;
    readonly formatDay: (day: string) => string;
  },
): AttentionItem[] => {
  const { view, account, today, formatDay } = scope;

  if (view === "uncategorized") {
    return [];
  }

  const budgeted = view === "offbudget" ? false : view !== null || account?.onBudget === true;
  const items: AttentionItem[] = [];

  if (budgeted) {
    items.push({
      id: "uncategorized",
      count: attention.uncategorized,
      open: "uncategorized",
      done: "Every transaction has a category",
      action: { kind: "check", check: "uncategorized" },
    });
  }

  items.push({
    id: "stale",
    count: attention.oldUncleared,
    open: "not cleared for over 30 days",
    done: "Nothing old is waiting to clear",
    action: { kind: "check", check: "stale" },
  });

  if (view === null && attention.lastReconciled !== null) {
    const days = daysBetween(attention.lastReconciled, today);
    items.push({
      id: "reconcile",
      count: days >= RECONCILE_AFTER_DAYS && attention.toReconcile > 0 ? days : 0,
      open: "days since the last reconciled transaction",
      done: "Reconciled recently",
      title: `Reconciled through ${formatDay(attention.lastReconciled)}. ${attention.toReconcile} cleared since then.`,
      action: { kind: "status", status: "cleared" },
    });
  }

  items.push({
    id: "missed",
    count: attention.missedSchedules,
    open: attention.missedSchedules === 1 ? "missed schedule" : "missed schedules",
    done: "No schedule was missed",
    action: { kind: "missed" },
  });

  return items;
};

export type Editing =
  | { readonly kind: "new" }
  | { readonly kind: "selection" }
  | { readonly kind: "row"; readonly row: RegisterRow }
  | { readonly kind: "rule"; readonly rule: Partial<Rule>; readonly back: Editing };

export const editedRow = (editing: Editing | null, rows: readonly RegisterRow[]) =>
  editing?.kind === "row"
    ? (rows.find((row) => row.postingId === editing.row.postingId) ?? editing.row)
    : undefined;
