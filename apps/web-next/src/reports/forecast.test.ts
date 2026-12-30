import { addMonths, currentMonth } from "@reeve/contract/rules";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  balancesOf,
  contentNote,
  dayAt,
  firstLine,
  forecastMode,
  freeLineId,
  heldFrame,
  monthly,
  nextLine,
  savedForecast,
  tally,
  withAccounts,
} from "./forecast.ts";
import { BalanceForecastSettings } from "./settings.ts";
import type { BalanceForecastMeta, ForecastLine } from "./settings.ts";

const isSettings = Schema.is(BalanceForecastSettings);

const condition = { field: "category", op: "is", value: "c" } as const;

const single: BalanceForecastMeta = {
  accounts: ["a"],
  conditions: [condition],
  timeFrame: { start: "2026-01", end: "2026-06", mode: "static" },
};

describe("a forecast's lines", () => {
  it("start from the accounts and filters of the single forecast", () => {
    assert.deepInclude(firstLine(single), {
      name: "Line 1",
      accounts: ["a"],
      conditions: [condition],
    });
  });

  it("get ids no other line has, also after one is removed", () => {
    const first = firstLine(single);
    const second = nextLine([first]);
    const third = nextLine([second]);

    assert.strictEqual(second.name, "Line 2");
    assert.lengthOf(new Set([first.id, second.id, third.id]), 3);
    assert.notStrictEqual(freeLineId([third]), third.id);
  });

  it("choose every account by naming none", () => {
    const line: ForecastLine = firstLine(single);

    assert.notProperty(withAccounts(line, []), "accounts");
    assert.deepInclude(withAccounts(line, ["b"]), { accounts: ["b"] });
  });

  it("give way to a tracking budget's forecast, in a tracking book alone", () => {
    const compared = { ...single, source: "tracking-budget", series: [firstLine(single)] } as const;

    assert.deepStrictEqual(forecastMode(compared, true), { tracking: true, series: null });
    assert.lengthOf(forecastMode(compared, false).series ?? [], 1);
  });
});

describe("saving a forecast", () => {
  it("writes settings the book accepts, with whole days for its ends", () => {
    const written = savedForecast(single, false);

    assert.isTrue(isSettings(written));
    assert.deepInclude(written, { startDate: "2026-01-01", endDate: "2026-06-30" });
    assert.deepInclude(written, { granularity: "Monthly", source: "schedules", yAxisBase: "Auto" });
  });

  it("names every line, and takes its filters from the first", () => {
    const line = { ...firstLine(single), name: " ", conditions: [] };
    const written = savedForecast({ ...single, series: [line, nextLine([line])] }, false);

    assert.deepStrictEqual(
      written.series?.map(({ name }) => name),
      ["Line 1", "Line 2"],
    );

    assert.deepStrictEqual(written.conditions, []);
    assert.deepStrictEqual(written.accounts, ["a"]);
  });

  it("opens an old report by its dates, and a new one on the year ahead", () => {
    assert.deepStrictEqual(heldFrame({ startDate: "2026-02-03", endDate: "2026-04-05" }), {
      start: "2026-02-03",
      end: "2026-04-05",
      mode: "static",
    });

    assert.deepStrictEqual(heldFrame({}), {
      start: currentMonth(),
      end: addMonths(currentMonth(), 11),
      mode: "static",
    });
  });

  it("moves between months and days", () => {
    const daily = { start: "2026-02-03", end: "2026-02-20", mode: "static" } as const;

    assert.deepStrictEqual(monthly(daily), { ...daily, start: "2026-02", end: "2026-02" });
    assert.strictEqual(dayAt("2026-02", "end"), "2026-02-28");
    assert.strictEqual(dayAt("2026-02-03", "end"), "2026-02-03");
  });
});

describe("what a forecast shows", () => {
  it("leaves a gap where a line has no balance", () => {
    const rows = [
      { date: "2026-01", series1: 5 },
      { date: "2026-02", series2: 7 },
    ];

    assert.deepStrictEqual(balancesOf(rows, "series1"), [5, null]);
  });

  it("counts what is scheduled in words", () => {
    const words = { comparison: false, tracking: false, filtered: false };

    assert.match(contentNote({ scheduledOccurrences: 1 }, words), /^1 scheduled transaction /u);
    assert.match(contentNote({ scheduledOccurrences: 11 }, words), /^11 scheduled transactions /u);
  });

  it.prop(
    "totals the shown schedules and the rest to the whole",
    [Schema.Array(Schema.Struct({ count: Schema.Int, amount: Schema.Int }))],
    ([rows]) => {
      const [shown, rest, all] = [rows.slice(0, 5), rows.slice(5), rows].map(tally);

      assert.strictEqual((shown?.amount ?? 0) + (rest?.amount ?? 0), all?.amount);
      assert.strictEqual((shown?.count ?? 0) + (rest?.count ?? 0), all?.count);
    },
  );
});
