import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

let checking: string;

let opening: string;

let food: string;

let start: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking", balance: 10_000 })).id;
    const ledger = yield* s.call("list_ledger_accounts");
    opening = present(ledger.find((each) => each.system === "opening")).id;

    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);

    food = present(categories.find((each) => each.name === "Food")).id;
    start = present(
      (yield* s.call("list_transactions", { account: checking })).rows[0],
    ).transactionId;
  }),
);

const sides = Effect.fnUntraced(function* sides(id: string) {
  return (yield* s.call("get_transaction", { id })).postings.map((each) => [
    each.accountId,
    each.amount,
  ]);
});

it.effect("takes a new amount and stays on Opening Balances", () =>
  Effect.gen(function* takesANewAmountAndStays() {
    yield* s.call("update_transaction", { id: start, account: checking, amount: 12_500 });
    expect(yield* sides(start)).toEqual([
      [checking, 12_500],
      [opening, -12_500],
    ]);
  }),
);

it.effect("takes the category it already has", () =>
  Effect.gen(function* takesTheCategoryItAlreadyHas() {
    yield* s.call("update_transaction", {
      id: start,
      account: checking,
      amount: 12_500,
      category: opening,
    });
    expect(yield* sides(start)).toEqual([
      [checking, 12_500],
      [opening, -12_500],
    ]);
  }),
);

it.effect("can still move to a category a person names", () =>
  Effect.gen(function* canStillMoveToACategory() {
    yield* s.call("update_transaction", { id: start, account: checking, category: food });
    expect(yield* sides(start)).toEqual([
      [checking, 10_000],
      [food, -10_000],
    ]);
  }),
);

it.effect("lets apply_rules change what a rule says about it", () =>
  Effect.gen(function* letsApplyRulesChangeWhatA() {
    const rule = yield* s.call("create_rule", {
      conditions: [{ op: "gt", field: "amount", value: 0 }],
      actions: [
        { op: "set", field: "cleared", value: false },
        { op: "set", field: "notes", value: "seen" },
      ],
    });

    const { updated } = yield* s.call("apply_rules", { rule: rule.id, ids: [start] });
    expect(updated.map((each) => each.id)).toEqual([start]);
    const { notes, postings } = yield* s.call("get_transaction", { id: start });
    expect(notes).toBe("seen");
    expect(postings.map((each) => each.accountId)).toEqual([checking, opening]);
  }),
);

it.effect("lets a rule move it to another account", () =>
  Effect.gen(function* letsARuleMoveItTo() {
    const other = (yield* s.call("create_account", { name: "Other" })).id;

    const rule = yield* s.call("create_rule", {
      conditions: [{ op: "gt", field: "amount", value: 0 }],
      actions: [{ op: "set", field: "account", value: other }],
    });

    yield* s.call("apply_rules", { rule: rule.id, ids: [start] });
    expect(yield* sides(start)).toEqual([
      [other, 10_000],
      [opening, -10_000],
    ]);
  }),
);

it.effect("keeps Opening Balances out of everyone else's reach", () =>
  Effect.gen(function* keepsOpeningBalancesOutOfEveryone() {
    const entered = yield* s.fails("create_transaction", {
      date: today(),
      account: checking,
      amount: -100,
      category: opening,
    });

    expect(entered._tag).toBe("InvalidRequest");

    const { id } = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -100,
      category: food,
    });

    const changed = yield* s.fails("update_transaction", {
      id,
      account: checking,
      category: opening,
    });

    expect(changed._tag).toBe("InvalidRequest");
  }),
);
