import { Effect } from "effect";
import { addMonths, currentMonth } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { present, scratch } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

let food: string;

let general: string;

const month = currentMonth();

const next = addMonths(month, 1);

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    const [group] = yield* s.call("list_categories");
    const [first, second] = present(group).categories;
    food = present(first).id;
    general = present(second).id;
  }),
);

const generalIn = Effect.fnUntraced(function* generalIn(at: string) {
  const [view] = (yield* s.call("get_budget", { month: at, count: 1 })).months;
  return present(present(view).categories.find((each) => each.id === general));
});

describe("deleting a category into another", () => {
  it.effect("keeps the other's rollover off in the months before it was set", () =>
    Effect.gen(function* keepsTheOtherOffBefore() {
      yield* s.call("set_carryover", { month, category: food, carryover: true });
      yield* s.call("set_carryover", { month: next, category: general, carryover: false });
      yield* s.call("delete_category", { id: food, transferCategory: general });
      expect((yield* generalIn(month)).carryover).toBe(false);
      expect((yield* generalIn(next)).carryover).toBe(false);
    }),
  );

  it.effect("does not turn on rollover for one that never had it", () =>
    Effect.gen(function* doesNotTurnOnRollover() {
      yield* s.call("set_carryover", { month, category: food, carryover: true });
      yield* s.call("delete_category", { id: food, transferCategory: general });
      expect((yield* generalIn(month)).carryover).toBe(false);
    }),
  );

  it.effect("keeps the other's rollover on past its last month, and adds the amounts", () =>
    Effect.gen(function* keepsTheOtherOnPastItsLast() {
      yield* s.call("set_carryover", { month, category: general, carryover: true });
      const { end } = (yield* s.call("get_budget", { month })).range;
      const past = addMonths(end, 1);
      yield* s.call("set_budget", { month, category: general, amount: 200 });
      yield* s.call("set_budget", { month, category: food, amount: 100 });
      yield* s.call("set_budget", { month: past, category: food, amount: 300 });
      yield* s.call("delete_category", { id: food, transferCategory: general });
      expect(yield* generalIn(month)).toMatchObject({ budgeted: 300, carryover: true });
      expect(yield* generalIn(past)).toMatchObject({ budgeted: 300, carryover: true });
    }),
  );
});
