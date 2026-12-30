import type { Recurrence, Schedule } from "@reeve/contract/catalog";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { discovered, scheduleActivity } from "#testing/fixtures";
import { draftOf } from "./draft.ts";
import {
  monthlyCost,
  openedFields,
  ordinal,
  PatternSchema,
  previewOf,
  refusalOf,
  saveBody,
  withDayType,
} from "./form.ts";
import type { ScheduleFields } from "./form.ts";

const TODAY = "2026-11-02";

const format = (value: number) => (value / 100).toFixed(2);

const parse = (text: string) =>
  text.trim() === "" || Number.isNaN(Number(text)) ? null : Math.round(Number(text) * 100);

const opened = (schedule: Schedule | null, draft = {}) =>
  openedFields({ schedule, draft, today: TODAY, format });

const blank = opened(null);

const Cents = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: -1_000_000, maximum: -1 })));

const RECURRENCE = Schema.Struct({
  start: Schema.Literals(["2026-01-31", "2026-11-02"]),
  frequency: Schema.Literals(["daily", "weekly", "monthly", "yearly"]),
  interval: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 52 }))),
  patterns: Schema.Array(PatternSchema),
  weekend: Schema.Literals(["stay", "before", "after"]),
  end: Schema.Literals(["never", "after_n_occurrences", "on_date"]),
});

const recurrenceOf = ({
  end,
  weekend,
  ...rest
}: typeof RECURRENCE.Type): Recurrence & { readonly patterns: readonly unknown[] } => {
  const weekends =
    weekend === "stay" ? { skipWeekend: false } : { skipWeekend: true, weekendSolveMode: weekend };

  const ends = {
    never: { endMode: "never" } as const,
    after_n_occurrences: { endMode: "after_n_occurrences", endOccurrences: 6 } as const,
    on_date: { endMode: "on_date", endDate: "2027-01-01" } as const,
  }[end];

  return {
    ...rest,
    patterns: rest.frequency === "monthly" ? rest.patterns : [],
    ...weekends,
    ...ends,
  };
};

const refused = (changes: Partial<ScheduleFields>) => refusalOf({ ...blank, ...changes }, parse);

describe("the schedule editor's fields", () => {
  it.prop(
    "opening a schedule and saving it untouched writes back what it holds",
    [RECURRENCE, Cents, Cents, Schema.Literals(["is", "isapprox", "isbetween"])],
    ([drawn, first, second, op]) => {
      const date = recurrenceOf(drawn);

      const amount =
        op === "isbetween"
          ? ({ op, value: { num1: first, num2: second } } as const)
          : ({ op, value: first } as const);

      const schedule = scheduleActivity("Rent", { date, amount, notes: "Flat 3" });
      const body = saveBody(opened(schedule), parse);
      const { start, ...recurs } = date;

      expect(body).toMatchObject({
        ...recurs,
        date: start,
        amount: first,
        amountOp: op,
        name: "Rent",
        payee: "Landlord",
        account: "a",
        category: "c",
        notes: "Flat 3",
        postsTransaction: false,
      });
      expect(body).toMatchObject(op === "isbetween" ? { amountTo: second } : {});
    },
  );

  it("starts a new one today, every month, going out", () => {
    expect(saveBody(blank, parse)).toEqual({
      name: null,
      payee: null,
      account: null,
      amount: -0,
      amountOp: "is",
      date: TODAY,
      dateOp: "isapprox",
      frequency: "monthly",
      interval: 1,
      patterns: [],
      skipWeekend: false,
      endMode: "never",
      postsTransaction: false,
      category: null,
      notes: null,
    });
  });

  it("starts from what repeats in the history", () => {
    const found = discovered("p", { payee: "Adobe", amount: -2199 });

    expect(saveBody(opened(null, draftOf(found)), parse)).toMatchObject({
      payee: "Adobe",
      account: "a",
      amount: -2199,
      date: "2026-10-10",
      frequency: "monthly",
    });
  });

  it("a one-off has no frequency and no recurrence to preview", () => {
    const once = opened(scheduleActivity("Tax", { date: "2026-11-20" }));

    expect([once.repeats, saveBody(once, parse)?.frequency, previewOf(once)]).toEqual([
      false,
      null,
      null,
    ]);
  });

  it("refuses an amount that is not a number, and missing days", () => {
    expect(refused({})).toBeNull();
    expect(refused({ amountText: "x" })).toBe("The amount is not a number.");
    expect(refused({ amountToText: "x" })).toBeNull();
    expect(refused({ amountOp: "isbetween", amountToText: "x" })).toBe(
      "The amount is not a number.",
    );
    expect(refused({ date: "" })).toBe("The schedule needs a date.");
    expect(refused({ endMode: "on_date" })).toBe("The schedule needs the day it ends.");
    expect(refused({ endMode: "on_date", repeats: false })).toBeNull();
  });

  it("previews the dates before the end day is chosen", () => {
    const ending: ScheduleFields = { ...blank, endMode: "on_date" };

    expect(previewOf(ending)).not.toHaveProperty("endMode");
    expect(previewOf({ ...ending, endDate: "2027-01-01" })).toMatchObject({
      endMode: "on_date",
      endDate: "2027-01-01",
      count: 5,
    });
  });

  it("says what it costs a month, from the middle of a range", () => {
    const yearly: ScheduleFields = {
      ...blank,
      frequency: "yearly",
      amountOp: "isbetween",
      amountText: "100",
      amountToText: "140",
    };

    expect(monthlyCost(yearly, parse)).toBe(1000);
    expect(monthlyCost({ ...yearly, interval: "2" }, parse)).toBe(500);
    expect(monthlyCost({ ...yearly, frequency: "monthly" }, parse)).toBeNull();
    expect(monthlyCost({ ...yearly, amountText: "x" }, parse)).toBeNull();
  });
});

describe("a day in the month", () => {
  it("counts in words", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 31].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "31st",
    ]);
  });

  it("falls back to the first when a month has no such weekday", () => {
    expect(withDayType({ type: "day", value: 15 }, "FR")).toEqual({ type: "FR", value: 1 });
    expect(withDayType({ type: "day", value: -1 }, "FR")).toEqual({ type: "FR", value: -1 });
    expect(withDayType({ type: "FR", value: 3 }, "day")).toEqual({ type: "day", value: 3 });
  });
});
