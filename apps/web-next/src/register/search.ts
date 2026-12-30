import type { Account, CategoryGroup } from "@reeve/contract";
import { addDays } from "@reeve/contract/rules";
import type { Input } from "@reeve/contract/operations";
import { Schema } from "effect";
import type { Types } from "effect";
import { scopeInput, UNCATEGORIZED, VIEWS } from "#accounts/scope";
import { categoryOptions } from "#categories/options";
import { chosen, facetCount } from "#components/facet-values";
import type { FacetGroup, FacetValue } from "#components/facet-values";
import { monthDays } from "#components/months";
import type { AppRoute } from "#routes";

export const PAGE = 200;

export const CheckSchema = Schema.Literals(["uncategorized", "stale"]);

export type Check = typeof CheckSchema.Type;

export const CHECKS: Readonly<Record<Check, string>> = {
  uncategorized: "Uncategorized",
  stale: "Not cleared for over 30 days",
};

const FILTERS = ["accounts", "categories", "payees", "status"] as const;

export type RegisterSearch = ReturnType<typeof AppRoute.Register>["search"];

export interface RegisterFilter {
  readonly filters: FacetValue;
  readonly month: string | undefined;
  readonly check: Check | undefined;
}

const nonEmpty = (source: Readonly<Record<string, readonly string[] | undefined>>): FacetValue =>
  Object.fromEntries(
    FILTERS.flatMap((key) => {
      const values = source[key];

      return values === undefined || values.length === 0 ? [] : [[key, values]];
    }),
  );

export const filterFrom = ({ check, month, ...search }: RegisterSearch): RegisterFilter => ({
  filters: nonEmpty(search),
  month,
  check,
});

export const searchFrom = ({ check, filters, month }: RegisterFilter): RegisterSearch => ({
  ...nonEmpty(filters),
  month,
  check,
});

export const isFiltered = (query: string, { check, filters, month }: RegisterFilter): boolean =>
  query.trim() !== "" || facetCount(filters) > 0 || month !== undefined || check !== undefined;

export const accountAt = (param: string): string | null =>
  param === UNCATEGORIZED || Object.hasOwn(VIEWS, param) ? null : param;

const StatusSchema = Schema.Literals(["uncleared", "cleared", "reconciled"]);

const isStatus = Schema.is(StatusSchema);

export const STATUSES: readonly {
  readonly value: typeof StatusSchema.Type;
  readonly label: string;
}[] = [
  { value: "uncleared", label: "Not cleared" },
  { value: "cleared", label: "Cleared" },
  { value: "reconciled", label: "Reconciled" },
];

export const scopeOf = (param: string) =>
  param === UNCATEGORIZED ? { uncategorized: true } : { ...scopeInput(param) };

type RegisterInput = Omit<Types.Mutable<Input<"list_transactions">>, "book">;

const STALE_DAYS = 30;

export interface RegisterQuestion extends RegisterFilter {
  readonly param: string;
  readonly query: string;
  readonly today: string;
}

export const registerInput = ({
  check,
  filters,
  month,
  param,
  query,
  today,
}: RegisterQuestion): RegisterInput => {
  const input: RegisterInput = scopeOf(param);
  const status = chosen(filters, "status")?.filter(isStatus);

  if (query.trim() !== "") {
    input.query = query.trim();
  }

  for (const key of ["accounts", "categories", "payees"] as const) {
    const values = chosen(filters, key);

    if (values !== undefined) {
      input[key] = values;
    }
  }

  if (status !== undefined) {
    input.status = status;
  }

  if (month !== undefined) {
    Object.assign(input, monthDays(month));
  }

  if (check === "uncategorized") {
    input.uncategorized = true;
  }

  if (check === "stale") {
    const staleTo = addDays(today, -(STALE_DAYS + 1));

    input.status = ["uncleared"];
    input.to = input.to !== undefined && input.to < staleTo ? input.to : staleTo;
  }

  return input;
};

export const summedAccounts = (param: string, accounts: readonly Account[]): readonly Account[] => {
  const only = accountAt(param);

  if (only !== null) {
    return accounts.filter(({ id }) => id === only);
  }

  return accounts.filter(({ closed, onBudget }) => {
    if (closed) {
      return false;
    }

    return param === "budgeted" ? onBudget : param !== "offbudget" || !onBudget;
  });
};

export const filterGroups = (
  accounts: readonly Account[] | null,
  groups: readonly CategoryGroup[],
): readonly FacetGroup[] => [
  ...(accounts === null
    ? []
    : [
        {
          id: "accounts",
          label: "Account",
          options: accounts.map(({ id, name }) => ({ value: id, label: name })),
        },
      ]),
  {
    id: "categories",
    label: "Category",
    options: categoryOptions(groups).map(({ depth, group, label, value }) => ({
      value,
      label,
      depth,
      hint: group,
    })),
  },
  { id: "status", label: "Status", options: STATUSES },
];

export const emptyWords = (param: string, filtered: boolean): string => {
  if (filtered) {
    return "No transaction matches.";
  }

  return param === UNCATEGORIZED ? "Nothing to categorize." : "No transactions.";
};
