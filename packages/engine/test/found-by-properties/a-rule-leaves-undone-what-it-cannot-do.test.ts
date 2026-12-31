import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { SetAction, RuleCondition, Scratch } from "../helpers.ts";

let s: Scratch;

let checking: string;

let savings: string;

let food: string;

let general: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking" })).id;
    savings = (yield* s.call("create_account", { name: "Savings", onBudget: false })).id;
    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);
    const named = (name: string) => present(categories.find((each) => each.name === name)).id;
    [food, general] = [named("Food"), named("General")];
  }),
);

const ruleForEveryone = (action: Omit<SetAction, "op">) =>
  s.call("create_rule", {
    conditions: [{ op: "contains", field: "notes", value: "x" }],
    actions: [{ op: "set", ...action }],
    recategorize: false,
  });

it.effect("keeps the amount of a split when a rule sets another", () =>
  Effect.gen(function* keepsTheAmountOfASplit() {
    yield* ruleForEveryone({ field: "amount", value: -999 });
    const made = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -300,
      notes: "x",
      splits: [
        { amount: -100, category: food },
        { amount: -200, category: general },
      ],
    });
    expect(made.postings.map((each) => each.amount)).toEqual([-300, 100, 200]);
  }),
);

it.effect("still sets the amount of an entry with no splits", () =>
  Effect.gen(function* stillSetsTheAmountOfAn() {
    yield* ruleForEveryone({ field: "amount", value: -999 });
    const made = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -300,
      notes: "x",
    });
    expect(present(made.postings[0]).amount).toBe(-999);
  }),
);

it.effect("keeps the account of a transfer when a rule moves it onto the other side", () =>
  Effect.gen(function* keepsTheAccountOfATransfer() {
    yield* ruleForEveryone({ field: "account", value: savings });
    const made = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -300,
      notes: "x",
      transferAccount: savings,
    });
    expect(made.postings.map((each) => each.accountId)).toEqual([checking, savings]);
  }),
);

it.effect("keeps the account of a split when a rule moves it onto one of its transfers", () =>
  Effect.gen(function* keepsTheAccountOfASplit() {
    yield* ruleForEveryone({ field: "account", value: savings });
    const made = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -300,
      notes: "x",
      splits: [
        { amount: -100, transferAccount: savings },
        { amount: -200, category: food },
      ],
    });
    expect(present(made.postings[0]).accountId).toBe(checking);
  }),
);

it.effect("imports a row when one rule splits it and another changes its amount", () =>
  Effect.gen(function* importsARowWhenOneRule() {
    const conditions: RuleCondition[] = [
      { op: "contains", field: "imported_payee", value: "Shop" },
    ];
    yield* s.call("create_rule", {
      conditions,
      actions: [
        { op: "set-split-amount", splitIndex: 1, method: "remainder" },
        { op: "set", field: "category", splitIndex: 1, value: food },
      ],
      recategorize: false,
    });
    yield* s.call("create_rule", {
      conditions,
      actions: [{ op: "set", field: "amount", value: -999 }],
      recategorize: false,
    });
    yield* s.call("import_transactions", {
      account: checking,
      rows: [{ date: today(), amount: -300, payee: "Shop" }],
    });
    const { rows } = yield* s.call("list_transactions", { account: checking });
    expect(rows).toHaveLength(1);
  }),
);

it.effect("keeps the rest of what the rule did", () =>
  Effect.gen(function* keepsTheRestOfWhatThe() {
    yield* s.call("create_rule", {
      conditions: [{ op: "contains", field: "notes", value: "x" }],
      actions: [
        { op: "set", field: "amount", value: -999 },
        { op: "set", field: "payee", value: (yield* s.call("create_payee", { name: "Shop" })).id },
      ],
      recategorize: false,
    });

    const made = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -300,
      notes: "x",
      splits: [
        { amount: -100, category: food },
        { amount: -200, category: general },
      ],
    });
    expect(made.payee).toBe("Shop");
    expect(present(made.postings[0]).amount).toBe(-300);
  }),
);

it.effect("keeps a transfer off the budget when moving it there would count its category", () =>
  Effect.gen(function* keepsATransferOffTheBudget() {
    const broker = (yield* s.call("create_account", { name: "Broker", onBudget: false })).id;
    yield* s.call("create_transaction", { date: today(), account: checking, amount: -100 });
    const ledger = yield* s.call("list_ledger_accounts");
    const uncategorized = present(ledger.find((each) => each.system === "uncategorized")).id;
    yield* ruleForEveryone({ field: "account", value: checking });
    const made = yield* s.call("create_transaction", {
      date: today(),
      account: broker,
      amount: -300,
      notes: "x",
      transferAccount: savings,
      category: uncategorized,
    });
    expect(made.postings.map((each) => each.accountId)).toEqual([broker, savings]);
  }),
);
