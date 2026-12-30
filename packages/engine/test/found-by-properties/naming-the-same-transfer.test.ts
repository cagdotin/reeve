import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

let checking: string;

let savings: string;

let food: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking" })).id;
    savings = (yield* s.call("create_account", { name: "Savings", onBudget: false })).id;

    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);

    food = present(categories.find((each) => each.name === "Food")).id;
  }),
);

const transferCategory = Effect.fnUntraced(function* transferCategory(id: string) {
  return present(
    (yield* s.call("get_transaction", { id })).postings.find((p) => p.accountId === savings),
  ).categoryId;
});

it.effect("keeps the category when the budget side names the transfer it already is", () =>
  Effect.gen(function* keepsTheCategoryWhenTheBudget() {
    const { id } = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -1000,
      transferAccount: savings,
      category: food,
    });

    yield* s.call("update_transaction", { id, account: checking, transferAccount: savings });
    expect(yield* transferCategory(id)).toBe(food);
  }),
);
