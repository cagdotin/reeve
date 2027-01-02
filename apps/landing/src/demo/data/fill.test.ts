import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { catalog } from "@reeve/contract/catalog";
import { addDays, monthOf, today as currentDay } from "@reeve/contract/rules";
import { Effect, Option } from "effect";
import { vi } from "vitest";
import {
  envelopeOf,
  localNoon,
  present,
  scratch,
} from "../../../../../packages/engine/test/helpers.ts";
import { fillDemo } from "./fill.ts";

const DAYS = ["2027-01-01", "2027-02-28", "2028-02-29", "2027-05-31", "2027-08-14"];

const NOT_IN_THE_DEMO = {
  list_banks: "the demo has no bank",
  list_custom_reports: "a visitor makes their own",
  list_dismissed_imports: "the demo has no bank",
  list_page_widgets: "asks for one page, and no page starts with widgets of its own",
  list_saved_reports: "a visitor makes their own",
  list_schedule_dates: "asks for one schedule, and list_schedules has them",
  list_tags: "a visitor makes their own",
  list_unassigned_lines: "every receipt line of the demo has its product",
};

const A_FILLED_LIST = /\[[^\]]/u;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(DAYS)("a demo opened on %s", (today) => {
  it.effect("has this month's money, ends today and is never short", () =>
    Effect.gen(function* demoOn() {
      vi.setSystemTime(localNoon(today));
      const s = yield* scratch;
      const { id } = yield* s.call("create_book", { name: "Demo", empty: true });
      yield* fillDemo(s.call, today);

      const { rows } = yield* s.call("list_transactions", { limit: 1000 });
      const dates = rows.map(({ date }) => date).toSorted();
      expect(dates.at(-1)).toBe(today);
      expect(present(dates[0]) < addDays(today, -330)).toBe(true);
      expect(dates.filter((date) => monthOf(date) === monthOf(today)).length).toBeGreaterThan(2);

      const { months } = yield* s.call("get_budget", { month: monthOf(today) });
      expect(envelopeOf(months[0]).toBudget).toBe(6240);

      const accounts = yield* s.call("list_accounts", {});
      const checking = present(accounts.find(({ name }) => name === "Checking"));
      expect(checking.balance).toBeGreaterThan(0);

      const schedules = yield* s.call("list_schedules", {});
      expect(schedules.filter(({ nextDate }) => present(nextDate) <= today)).toEqual([]);

      expect((yield* s.call("check_book", { id })).problems).toEqual([]);
    }),
  );
});

it.effect("the demo has something behind every list of the catalog", () =>
  Effect.gen(function* demoLists() {
    const s = yield* scratch;
    yield* s.call("create_book", { name: "Demo", empty: true });
    yield* fillDemo(s.call, currentDay());
    const lists = Object.keys(catalog).filter((name) => name.startsWith("list_"));
    const empty: string[] = [];
    for (const name of lists) {
      const answer = yield* Effect.option(s.run(name));
      if (!Option.exists(answer, (value) => A_FILLED_LIST.test(JSON.stringify(value)))) {
        empty.push(name);
      }
    }
    expect(
      empty.toSorted(),
      "The demo shows nothing for a list, or a list named in NOT_IN_THE_DEMO has data now. Add demo data in apps/landing/src/demo/data/fill.ts, or name the list and the reason in NOT_IN_THE_DEMO.",
    ).toEqual(Object.keys(NOT_IN_THE_DEMO));
  }),
);
