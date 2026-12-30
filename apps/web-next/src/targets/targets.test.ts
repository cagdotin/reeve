import type { LeftoverRule, Target } from "@reeve/contract/targets";
import { TARGET_KINDS } from "@reeve/contract/targets";
import { describe, expect, it } from "@effect/vitest";
import * as fc from "fast-check";
import { book, category, categoryGroup } from "#testing/fixtures";
import {
  adjustmentForm,
  cadenceOf,
  withCadence,
  withCapPeriod,
  withDirection,
  withHistory,
  withSize,
  withUnit,
} from "./changes.ts";
import { marksOf, targetsOf } from "./category-targets.ts";
import {
  checkDraft,
  contextOf,
  leftoverForm,
  leftoverRules,
  newTarget,
  withChoice,
  withNewPool,
  withoutPool,
  withPool,
} from "./draft.ts";
import { readField, showField } from "./field-text.ts";
import { previewLine } from "./preview-line.ts";
import { appliedToast, checkToast, cleanupToast } from "./toasts.ts";

const name = fc.stringMatching(/^[A-Za-z]{1,8}$/u);

const weight = fc.integer({ min: 1, max: 9 });

const rule: fc.Arbitrary<LeftoverRule> = fc.oneof(
  fc.record({ kind: fc.constant("receive" as const), weight }),
  fc.record({ kind: fc.constant("pool-receive" as const), pool: name, weight }),
  fc.record({ kind: fc.constant("pool-cover" as const), pool: name }),
  fc.record({ kind: fc.constant("give-back" as const) }),
  fc.record({ kind: fc.constant("send" as const), to: name }),
  fc.record({ kind: fc.constant("pool-give" as const), pool: name }),
);

const sorted = (rules: readonly LeftoverRule[]) =>
  rules.map((each) => JSON.stringify(each, Object.keys(each).toSorted())).toSorted();

describe("the leftover form", () => {
  it("gives back every rule it was opened with, also ones it has no field for", () => {
    fc.assert(
      fc.property(fc.array(rule, { maxLength: 6 }), (rules) => {
        expect(sorted(leftoverRules(leftoverForm(rules)) ?? [])).toStrictEqual(sorted(rules));
      }),
    );
  });

  it("is incomplete until a send has a category and a pool a name", () => {
    const form = leftoverForm([]);

    expect(leftoverRules(withChoice(form, "send"))).toBeNull();
    expect(leftoverRules(withChoice(form, "pool-give"))).toBeNull();
    expect(leftoverRules(withNewPool(form, "a"))).toBeNull();
    expect(leftoverRules(withChoice(form, "keep"))).toStrictEqual([]);
  });

  it("changes and removes one pool rule by its key", () => {
    const form = withNewPool(withNewPool(leftoverForm([]), "a"), "b");
    const named = withPool(withPool(form, "a", { pool: " Bills " }), "b", { kind: "pool-cover" });

    expect(leftoverRules(withoutPool(named, "b"))).toStrictEqual([
      { kind: "pool-receive", pool: "Bills", weight: 1 },
    ]);
  });
});

const context = contextOf({
  month: "2026-07",
  schedules: [
    { name: "Old", completed: true },
    { name: "Rent", completed: false },
    { name: "", completed: false },
    { name: null, completed: false },
  ],
  groups: [
    categoryGroup("usual", [category("food", "usual")]),
    categoryGroup("income", [category("salary", "income")]),
  ],
});

describe("a new target", () => {
  it("is valid at once, whatever its kind", () => {
    for (const kind of TARGET_KINDS) {
      expect(checkDraft([newTarget(kind, context)], context, "2026-07").isValid).toBe(true);
    }
  });

  it("covers the first open schedule", () => {
    expect(newTarget("schedule", context)).toMatchObject({ schedule: "Rent" });
    expect(context.incomes).toStrictEqual([{ id: "salary", name: "salary" }]);
  });

  it("says what is wrong with it, or between two", () => {
    const lost: Target = {
      type: "schedule",
      priority: 0,
      schedule: "Gone",
      full: false,
      adjustment: null,
    };

    const goal: Target = { type: "goal", amount: 100 };

    expect(checkDraft([lost], context, "2026-07").problems[0]).toContain("Gone");
    expect(checkDraft([goal, goal], context, "2026-07")).toMatchObject({
      isValid: false,
      conflicts: [{ kind: "more-than-one-goal" }],
    });
  });
});

describe("changing a target", () => {
  const cap = { amount: 100, period: "monthly", start: null, hold: true } as const;

  const monthly = { type: "simple", priority: 2, monthly: 500, cap } as const;

  it("is monthly only at one month apart, and keeps the rest", () => {
    const weekly = withCadence(monthly, { unit: "week", every: 2 }, "2026-07-01");

    expect(weekly).toStrictEqual({
      type: "periodic",
      priority: 2,
      amount: 500,
      period: "week",
      every: 2,
      starting: "2026-07-01",
      cap,
    });
    expect(withCadence(weekly, { unit: "month", every: 1 }, "2026-08-01")).toStrictEqual(monthly);
    expect(cadenceOf(monthly)).toStrictEqual({ amount: 500, unit: "month", every: 1 });
  });

  it("starts the weeks of a weekly cap, and forgets them otherwise", () => {
    const weekly = withCapPeriod(cap, "weekly", "2026-07-01");

    expect(weekly.start).toBe("2026-07-01");
    expect(withCapPeriod(weekly, "daily", "2026-07-01").start).toBeNull();
  });

  it("adds or takes a size in its unit", () => {
    const none = adjustmentForm(null);

    expect(withDirection(none, "up")).toStrictEqual({ by: 10, unit: "percent" });
    expect(withDirection(adjustmentForm({ by: 5, unit: "fixed" }), "down")).toStrictEqual({
      by: -5,
      unit: "fixed",
    });
    expect(withSize(adjustmentForm({ by: -5, unit: "fixed" }), 7)?.by).toBe(-7);
    expect(withUnit(adjustmentForm({ by: -5, unit: "percent" }), "fixed")).toStrictEqual({
      by: -1000,
      unit: "fixed",
    });
    expect(withDirection(adjustmentForm({ by: 5, unit: "fixed" }), "none")).toBeNull();
  });

  it("keeps the months between an average and a copy", () => {
    const average = { type: "average", priority: 1, months: 6, adjustment: null } as const;

    expect(withHistory(average, "copy")).toStrictEqual({ type: "copy", priority: 1, monthsAgo: 6 });
  });
});

const read = (kind: "money" | "count" | "percent", text: string, min = 1) =>
  readField(book, { kind, min }, text);

describe("a number field", () => {
  it("reads back the money it shows", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), (cents) => {
        const text = showField(book, "money", cents);

        expect(readField(book, { kind: "money", min: 1 }, text)).toBe(cents);
      }),
    );
  });

  it("refuses what its kind cannot hold", () => {
    expect([read("money", "-5"), read("money", "x")]).toStrictEqual([null, null]);
    expect([read("count", "0"), read("count", "0", 0)]).toStrictEqual([null, 0]);
    expect([read("count", "1.5"), read("count", ""), read("count", "3")]).toStrictEqual([
      null,
      null,
      3,
    ]);
    expect([read("percent", "12.5"), read("percent", " ")]).toStrictEqual([12.5, null]);
  });
});

describe("a category's targets", () => {
  const own = {
    category: "food",
    name: "food",
    targets: [newTarget("fixed", context), newTarget("fixed", context), newTarget("goal", context)],
    leftovers: [{ kind: "give-back" }],
    sentences: [],
    lines: [],
    unreadable: [],
  } as const;

  it("show one mark per kind, then the leftovers", () => {
    expect(marksOf(own)).toStrictEqual(["fixed", "goal", "leftovers"]);
  });

  it("count only when there are any", () => {
    expect(targetsOf([own], "food")).toBe(own);
    expect(targetsOf([{ ...own, targets: [], leftovers: [] }], "food")).toBeNull();
    expect(targetsOf([], "food")).toBeNull();
  });
});

describe("what targets report", () => {
  it("previews the month's figure, or why there is none", () => {
    expect(previewLine(true, { budgeted: 300, problems: [] })).toStrictEqual({
      kind: "budgeted",
      budgeted: 300,
    });
    expect(previewLine(true, { budgeted: null, problems: ["No bill."] })).toMatchObject({
      text: "No bill.",
    });
    expect(previewLine(true, null)).toMatchObject({ text: "Working it out…" });
    expect(previewLine(false, { budgeted: 300, problems: [] })).toMatchObject({
      text: "Fix the targets above to see what they budget.",
    });
  });

  it("counts what was budgeted, and warns with each reason", () => {
    const month = "2026-07";

    expect(
      appliedToast({ month, message: "templates-applied", applied: 1, errors: [] }),
    ).toStrictEqual({
      type: "success",
      title: "Targets applied",
      description: "1 category budgeted",
    });
    expect(
      appliedToast({ month, message: "template-errors", applied: 0, errors: ["a", "b"] }),
    ).toMatchObject({ type: "warning", description: "a\nb" });
    expect(
      cleanupToast({
        month,
        message: "cleanup-applied",
        sources: 1,
        sinks: 1,
        warnings: [],
      }),
    ).toMatchObject({ type: "success", title: "Cleanup done" });
    expect(
      checkToast({ ok: false, problems: [{ category: "f", name: "Food", message: "bad line" }] }),
    ).toMatchObject({ type: "warning", description: "Food: bad line" });
  });
});
