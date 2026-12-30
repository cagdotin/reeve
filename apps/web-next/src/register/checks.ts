import type { Account, Book } from "@reeve/contract";
import type { Output } from "@reeve/contract/operations";
import { daysBetween } from "@reeve/contract/rules";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { UNCATEGORIZED } from "#accounts/scope";
import { day } from "#books/format";
import { withFacet } from "#components/facet-values";
import type { FacetValue } from "#components/facet-values";
import { accountAt, CheckSchema } from "./search.ts";
import type { RegisterFilter } from "./search.ts";

export type Attention = Output<"account_activity">["attention"];

export const NarrowingSchema = UiSchema.TaggedEnum({
  ByCheck: { check: CheckSchema },
  ByStatus: { status: Schema.Literal("cleared") },
});

export type Narrowing = typeof NarrowingSchema.Type;

export interface OpenCheck {
  readonly id: string;
  readonly count: number;
  readonly open: string;
  readonly done: string;
  readonly title?: string;
  readonly narrows: Narrowing;
}

const RECONCILE_AFTER_DAYS = 45;

export interface ChecksQuestion {
  readonly book: Book;
  readonly attention: Attention;
  readonly param: string;
  readonly account: Account | undefined;
  readonly today: string;
}

const isBudgeted = (param: string, account: Account | undefined): boolean =>
  accountAt(param) === null ? param !== "offbudget" : account?.onBudget === true;

export const openChecks = ({
  account,
  attention,
  book,
  param,
  today,
}: ChecksQuestion): readonly OpenCheck[] => {
  const { lastReconciled, oldUncleared, toReconcile, uncategorized } = attention;

  if (param === UNCATEGORIZED) {
    return [];
  }

  const days = lastReconciled === null ? 0 : daysBetween(lastReconciled, today);

  return [
    ...(isBudgeted(param, account)
      ? [
          {
            id: "uncategorized",
            count: uncategorized,
            open: "uncategorized",
            done: "Every transaction has a category",
            narrows: NarrowingSchema.ByCheck({ check: "uncategorized" }),
          },
        ]
      : []),
    {
      id: "stale",
      count: oldUncleared,
      open: "not cleared for over 30 days",
      done: "Nothing old is waiting to clear",
      narrows: NarrowingSchema.ByCheck({ check: "stale" }),
    },
    ...(accountAt(param) === null || lastReconciled === null
      ? []
      : [
          {
            id: "reconcile",
            count: days >= RECONCILE_AFTER_DAYS && toReconcile > 0 ? days : 0,
            open: "days since the last reconciled transaction",
            done: "Reconciled recently",
            title: `Reconciled through ${day(book, lastReconciled)}. ${toReconcile} cleared since then.`,
            narrows: NarrowingSchema.ByStatus({ status: "cleared" }),
          },
        ]),
  ];
};

export const allClear = (
  checks: readonly OpenCheck[],
  { missedSchedules }: Attention,
): string | null =>
  checks.length === 0 || missedSchedules > 0 || checks.some(({ count }) => count > 0)
    ? null
    : [...checks.map(({ done }) => done), "No schedule was missed"].join("\n");

const isOnly = (filters: FacetValue, group: string, value: string): boolean => {
  const values = filters[group];

  return values?.length === 1 && values[0] === value;
};

export const isNarrowed = ({ check, filters }: RegisterFilter, narrowing: Narrowing): boolean =>
  NarrowingSchema.match(narrowing, {
    ByCheck: (by) => check === by.check,
    ByStatus: ({ status }) => isOnly(filters, "status", status),
  });

export const toggleNarrowing = (filter: RegisterFilter, narrowing: Narrowing): RegisterFilter => {
  const on = isNarrowed(filter, narrowing);

  return NarrowingSchema.match(narrowing, {
    ByCheck: ({ check }) => ({ ...filter, check: on ? undefined : check }),
    ByStatus: ({ status }) => ({
      ...filter,
      filters: withFacet(filter.filters, "status", on ? [] : [status]),
    }),
  });
};
