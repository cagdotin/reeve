import { assert, describe, it } from "@effect/vitest";
import { account, book } from "#testing/fixtures";
import { allClear, isNarrowed, NarrowingSchema, openChecks, toggleNarrowing } from "./checks.ts";
import type { Attention, ChecksQuestion } from "./checks.ts";
import type { RegisterFilter } from "./search.ts";

const attention = (fields: Partial<Attention> = {}): Attention => ({
  uncategorized: 0,
  oldUncleared: 0,
  toReconcile: 0,
  lastReconciled: null,
  missedSchedules: 0,
  ...fields,
});

const checks = (fields: Partial<Attention> = {}, question: Partial<ChecksQuestion> = {}) =>
  openChecks({
    attention: attention(fields),
    book,
    param: "a",
    account: account("a"),
    today: "2026-11-02",
    ...question,
  });

const ids = (question: Partial<ChecksQuestion>) => checks({}, question).map(({ id }) => id);

const days = (lastReconciled: string, toReconcile: number, param = "a") =>
  checks({ lastReconciled, toReconcile }, { param }).find(({ id }) => id === "reconcile")?.count;

describe("what a register asks a person to look at", () => {
  it("asks about categories only on the budget", () => {
    assert.deepStrictEqual(ids({}), ["uncategorized", "stale"]);
    assert.deepStrictEqual(ids({ account: account("a", { onBudget: false }) }), ["stale"]);
    assert.deepStrictEqual(ids({ param: "offbudget", account: undefined }), ["stale"]);
    assert.deepStrictEqual(ids({ param: "all", account: undefined }), ["uncategorized", "stale"]);
    assert.deepStrictEqual(ids({ param: "uncategorized", account: undefined }), []);
  });

  it("asks to reconcile one account with something new, 45 days after the last time", () => {
    assert.strictEqual(days("2026-08-01", 3), 93);
    assert.strictEqual(days("2026-09-18", 1), 45);
    assert.strictEqual(days("2026-09-19", 1), 0);
    assert.strictEqual(days("2026-08-01", 0), 0);
    assert.isUndefined(days("2020-01-01", 9, "all"));
  });

  it("says all clear only when nothing is open, missed schedules included", () => {
    assert.strictEqual(
      allClear(checks(), attention()),
      "Every transaction has a category\nNothing old is waiting to clear\nNo schedule was missed",
    );
    assert.isNull(allClear(checks({ oldUncleared: 1 }), attention()));
    assert.isNull(allClear(checks(), attention({ missedSchedules: 1 })));
    assert.isNull(allClear([], attention()));
  });
});

describe("narrowing to a check", () => {
  const filter: RegisterFilter = {
    filters: { payees: ["p"], status: ["cleared", "uncleared"] },
    month: "2026-10",
    check: undefined,
  };

  const cleared = NarrowingSchema.ByStatus({ status: "cleared" });

  it("replaces a wider status, and a second click takes it off, leaving the rest", () => {
    const on = toggleNarrowing(filter, cleared);

    assert.isFalse(isNarrowed(filter, cleared));
    assert.deepStrictEqual(on.filters, { payees: ["p"], status: ["cleared"] });
    assert.deepStrictEqual(toggleNarrowing(on, cleared), { ...filter, filters: { payees: ["p"] } });
  });

  it("switches from one check to another", () => {
    const stale = toggleNarrowing(filter, NarrowingSchema.ByCheck({ check: "stale" }));
    const next = toggleNarrowing(stale, NarrowingSchema.ByCheck({ check: "uncategorized" }));

    assert.strictEqual(stale.check, "stale");
    assert.strictEqual(next.check, "uncategorized");
    assert.isUndefined(
      toggleNarrowing(next, NarrowingSchema.ByCheck({ check: "uncategorized" })).check,
    );
  });
});
