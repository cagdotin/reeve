import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { nextSort } from "#components/insights";
import { discovered, scheduleActivity } from "#testing/fixtures";
import { deletionText } from "./deletion.ts";
import {
  amountIsOutflow,
  amountLabel,
  attentionItems,
  DEFAULT_SORT,
  DESCENDING_FIRST,
  groupByUrgency,
  lastChargeTitle,
  matchesSearch,
  netLabel,
  newCandidates,
  passesFilters,
  relativeDay,
  scheduleFilterGroups,
  ScheduleSortKeySchema,
  sortSchedules,
  timesPerYear,
  unreadableText,
} from "./schedules.ts";
import type { ScheduleSort, ScheduleSortKey } from "./schedules.ts";

const TODAY = "2026-11-02";

const format = (value: number) => (value / 100).toFixed(2);

const Cents = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: -100_000, maximum: 100_000 })),
);

const day = (value: number) => ({ type: "day", value }) as const;

const nextOf = (sort: ScheduleSort, key: ScheduleSortKey) =>
  nextSort(sort, key, DESCENDING_FIRST, DEFAULT_SORT);

const between = (num1: number, num2: number) => ({
  op: "isbetween" as const,
  value: { num1, num2 },
});

const said = (fields: Parameters<typeof scheduleActivity>[1]) =>
  lastChargeTitle(scheduleActivity("Rent", fields), format, (date) => date);

describe("reading a row", () => {
  it("writes each amount op so it can be told apart", () => {
    expect(amountLabel({ op: "is", value: -1299 }, format)).toBe("12.99");
    expect(amountLabel({ op: "isapprox", value: -1299 }, format)).toBe("~12.99");
    expect(amountLabel({ op: "isapprox", value: 1299 }, format)).toBe("~+12.99");
    expect(amountLabel({ op: "isbetween", value: { num1: -9000, num2: -12_000 } }, format)).toBe(
      "90.00–120.00",
    );
    expect(amountLabel({ op: "isbetween", value: { num1: 100, num2: 200 } }, format)).toBe(
      "+1.00–2.00",
    );
    expect(amountLabel(null, format)).toBe("");
  });

  it("says how far off a day is", () => {
    expect(relativeDay(TODAY, TODAY)).toBe("today");
    expect(relativeDay("2026-11-03", TODAY)).toBe("tomorrow");
    expect(relativeDay("2026-11-01", TODAY)).toBe("yesterday");
    expect(relativeDay("2026-11-12", TODAY)).toBe("in 10 days");
    expect(relativeDay("2026-10-28", TODAY)).toBe("5 days ago");
  });

  it("counts a recurrence's times a year", () => {
    const on = { start: "2026-01-15" };
    expect(timesPerYear({ ...on, frequency: "yearly", interval: 1 })).toBe(1);
    expect(timesPerYear({ ...on, frequency: "monthly", interval: 3 })).toBe(4);
    expect(
      timesPerYear({ ...on, frequency: "monthly", interval: 1, patterns: [day(1), day(2)] }),
    ).toBe(24);
    expect(timesPerYear({ ...on, frequency: "weekly", interval: 2 })).toBe(26);
  });

  it("counts only the dates that happen", () => {
    const monthly = { frequency: "monthly", interval: 1 } as const;
    expect(timesPerYear({ ...monthly, start: "2026-01-31" })).toBe(7);
    expect(
      timesPerYear({
        ...monthly,
        start: "2026-01-01",
        patterns: [{ type: "day", value: 31 }],
      }),
    ).toBe(7);
    expect(
      timesPerYear({
        ...monthly,
        start: "2026-01-01",
        patterns: [{ type: "day", value: -1 }],
      }),
    ).toBe(12);

    const fifth = timesPerYear({
      ...monthly,
      start: "2026-01-01",
      patterns: [{ type: "FR", value: 5 }],
    });
    expect(fifth).toBeGreaterThan(4);
    expect(fifth).toBeLessThan(5);
    expect(timesPerYear({ frequency: "yearly", interval: 1, start: "2028-02-29" })).toBe(0.25);
  });

  it("reads a range's direction from the amounts, not its first end", () => {
    expect(amountIsOutflow(between(0, 100))).toBe(false);
    expect(amountIsOutflow(between(100, 0))).toBe(false);
    expect(amountIsOutflow(between(0, -100))).toBe(true);
    expect(amountIsOutflow(between(-100, 0))).toBe(true);
    expect(amountIsOutflow({ op: "is", value: 500 })).toBe(false);
    expect(amountIsOutflow({ op: "is", value: -500 })).toBe(true);
    expect(amountIsOutflow({ op: "is", value: 0 })).toBe(true);
    expect(amountIsOutflow(null)).toBe(true);
  });
});

describe("the table's order", () => {
  it("groups by urgency, leaving out empty groups", () => {
    const groups = groupByUrgency([
      scheduleActivity("a", { status: "paid" }),
      scheduleActivity("b", { status: "missed" }),
      scheduleActivity("c", { status: "due" }),
    ]);
    expect(groups.map((group) => group.label)).toEqual(["Missed", "Due today", "Paid"]);
  });

  it("sets apart what cannot be read, and says why", () => {
    const rows = [
      scheduleActivity("a", { status: "due" }),
      scheduleActivity("b", { status: "due", unreadable: "Its date cannot be read" }),
    ];
    expect(groupByUrgency(rows).map(({ label }) => label)).toEqual(["Cannot be read", "Due today"]);
    expect(unreadableText(rows)).toBe("b: Its date cannot be read.");
  });

  it("sorts on a header, with nothing to show last in either direction", () => {
    const rows = [
      scheduleActivity("a", { monthly: 0 }),
      scheduleActivity("b", { monthly: -500 }),
      scheduleActivity("c", { monthly: -900 }),
    ];
    const names = (descending: boolean) =>
      sortSchedules(rows, { key: "monthly", descending }).map((each) => each.name);
    expect(names(true)).toEqual(["c", "b", "a"]);
    expect(names(false)).toEqual(["b", "c", "a"]);
  });

  it("a third click on a header goes back to urgency", () => {
    const first = nextOf(DEFAULT_SORT, "amount");
    expect(first).toEqual({ key: "amount", descending: true });
    const second = nextOf(first, "amount");
    expect(second).toEqual({ key: "amount", descending: false });
    expect(nextOf(second, "amount")).toEqual(DEFAULT_SORT);
    expect(nextOf(DEFAULT_SORT, "name")).toEqual({ key: "name", descending: false });
  });
});

describe("money in the table", () => {
  it.prop(
    "an amount's direction and range never depend on which end comes first",
    [Cents, Cents],
    ([a, b]) => {
      expect(amountLabel(between(a, b), format)).toBe(amountLabel(between(b, a), format));
      expect(amountIsOutflow(between(a, b))).toBe(a + b <= 0);
    },
  );

  it.prop(
    "a group's sum is its rows', whatever their order",
    [Schema.Array(Cents)],
    ([amounts]) => {
      const rows = amounts.map((expected, index) => scheduleActivity(String(index), { expected }));
      const group = { status: "due", label: "Due today" } as const;
      let net = 0;
      for (const amount of amounts) {
        net += amount;
      }
      const sum = netLabel({ ...group, rows }, format);
      expect(sum).toBe(net === 0 ? "" : `${net > 0 ? "+" : ""}${format(Math.abs(net))}`);
      expect(netLabel({ ...group, rows: rows.toReversed() }, format)).toBe(sum);
    },
  );

  it("says why the last charge stands out", () => {
    expect(said({ drift: { actual: -1599, since: "2026-09-01" } })).toBe(
      "Charged about 15.99 since 2026-09-01; this schedule expects 10.00",
    );
    expect(said({ quiet: { dates: 3, lastCharge: "2026-08-01" } })).toBe(
      "3 dates passed with no charge; the last was on 2026-08-01",
    );
    expect(said({})).toBeUndefined();
  });

  it("says what deleting leaves", () => {
    const { linkedTransactions: _linked, ...plain } = scheduleActivity("Rent", {
      categoryId: null,
    });
    expect(deletionText({ ...plain, linkedTransactions: 0 })).toContain(
      "stop being linked to it. No transaction is linked to it.",
    );
    expect(deletionText({ ...plain, notes: "x", linkedTransactions: 2 })).toContain(
      "or getting its category and notes. 2 linked transactions stay in your accounts as they are.",
    );
  });
});

describe("sorting", () => {
  it.prop(
    "keeps every row, on any column and in either direction",
    [Schema.Array(Cents), ScheduleSortKeySchema, Schema.Boolean],
    ([amounts, key, descending]) => {
      const rows = amounts.map((amount, index) =>
        scheduleActivity(String(index), { expected: amount, monthly: amount }),
      );
      const sorted = sortSchedules(rows, { key, descending });
      expect(new Set(sorted)).toEqual(new Set(rows));
      expect(sorted).toHaveLength(rows.length);
    },
  );
});

describe("filters", () => {
  it("hides completed schedules until the status filter asks for them", () => {
    const done = scheduleActivity("Rent", { completed: true, status: "completed" });
    expect(passesFilters(done, {}, TODAY)).toBe(false);
    expect(passesFilters(done, { status: ["completed"] }, TODAY)).toBe(true);
    expect(passesFilters(scheduleActivity("Rent"), { status: ["completed"] }, TODAY)).toBe(false);
  });

  it("is any within a group and all across groups", () => {
    const rent = scheduleActivity("Rent", { accountId: "a", payeeId: "p" });
    expect(passesFilters(rent, { account: ["a", "b"] }, TODAY)).toBe(true);
    expect(passesFilters(rent, { account: ["a"], payee: ["other"] }, TODAY)).toBe(false);
    expect(passesFilters(rent, { direction: ["in"] }, TODAY)).toBe(false);
    expect(
      passesFilters(scheduleActivity("Rent", { accountId: null }), { account: ["a"] }, TODAY),
    ).toBe(false);
  });

  it("offers only options that would keep a row", () => {
    const groups = scheduleFilterGroups(
      [scheduleActivity("Rent", { categoryId: null, categoryName: null })],
      TODAY,
    );

    expect(groups.map((group) => group.id)).toEqual([
      "status",
      "direction",
      "check",
      "account",
      "payee",
    ]);
    expect(groups[2]?.options).toEqual([
      { value: "uncategorized", label: "No category", count: 1 },
    ]);
  });

  it("searches names, payees, accounts, categories and notes", () => {
    expect(matchesSearch(scheduleActivity("Rent", { notes: "Flat 3" }), "flat")).toBe(true);
    expect(matchesSearch(scheduleActivity("Rent"), "bills")).toBe(true);
    expect(matchesSearch(scheduleActivity("Rent"), "nope")).toBe(false);
  });

  it("each check filters to the schedules it counts", () => {
    const rows = [
      scheduleActivity("missed", { status: "missed" }),
      scheduleActivity("drift", { drift: { actual: -1200, since: "2026-09-01" } }),
      scheduleActivity("quiet", { quiet: { dates: 3, lastCharge: null } }),
      scheduleActivity("none", { categoryId: null }),
      scheduleActivity("ending", { endsOn: "2026-12-01" }),
      scheduleActivity("later", { endsOn: "2027-06-01" }),
      scheduleActivity("ended", { endsOn: "2026-10-01" }),
      scheduleActivity("loose", { accountId: null }),
      scheduleActivity("done", { completed: true, status: "completed", categoryId: null }),
    ];
    const items = attentionItems(rows, TODAY);
    expect(Object.fromEntries(items.map((item) => [item.id, item.count]))).toEqual({
      missed: 1,
      drift: 1,
      quiet: 1,
      uncategorized: 1,
      ending: 1,
      accountless: 1,
    });

    for (const item of items) {
      const kept = rows.filter((each) => passesFilters(each, item.filters, TODAY));
      expect(kept.length).toBe(1);
    }
  });
});

describe("found in the history", () => {
  it("leaves out what a schedule already covers and what was dismissed", () => {
    const rows = [scheduleActivity("Rent", { payeeId: "p", accountId: "a" })];
    expect(newCandidates([discovered("p")], rows, [])).toEqual([]);
    expect(newCandidates([discovered("p", { accountId: "other" })], rows, [])).toHaveLength(1);
    expect(newCandidates([discovered("q")], rows, ["a:q"])).toEqual([]);
    expect(newCandidates([discovered(null)], rows, [])).toHaveLength(1);
  });

  it("finds it again once its schedule is completed, largest first", () => {
    const rows = [scheduleActivity("Rent", { payeeId: "p", completed: true, status: "completed" })];
    const result = newCandidates(
      [discovered("q", { amount: -100 }), discovered("p", { amount: -900 })],
      rows,
      [],
    );
    expect(result.map((each) => each.payeeId)).toEqual(["p", "q"]);
  });
});
