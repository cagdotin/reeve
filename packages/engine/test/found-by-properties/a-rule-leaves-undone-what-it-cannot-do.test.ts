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

it.effect.each(["Uncategorized", "deleted"])(
  "keeps a transfer off the budget when moving it there would count a category that is %s",
  (kind) =>
    Effect.gen(function* keepsATransferOffTheBudget() {
      const broker = (yield* s.call("create_account", { name: "Broker", onBudget: false })).id;
      yield* s.call("create_transaction", { date: today(), account: checking, amount: -100 });
      const ledger = yield* s.call("list_ledger_accounts");
      const uncategorized = present(ledger.find((each) => each.system === "uncategorized")).id;
      yield* s.call("delete_category", { id: food });
      yield* ruleForEveryone({ field: "account", value: checking });
      const made = yield* s.call("create_transaction", {
        date: today(),
        account: broker,
        amount: -300,
        notes: "x",
        transferAccount: savings,
        category: kind === "deleted" ? food : uncategorized,
      });
      expect(made.postings.map((each) => each.accountId)).toEqual([broker, savings]);
    }),
);

it.effect("still refuses a missing category that was entered, whatever a rule does", () =>
  Effect.gen(function* stillRefusesAMissingCategory() {
    yield* s.call("delete_category", { id: food });
    yield* ruleForEveryone({ field: "account", value: savings });
    const entry = { date: today(), account: checking, amount: -300, notes: "x", category: food };
    expect((yield* s.fails("create_transaction", entry))._tag).toBe("NotFound");
  }),
);

const GONE = "00000000-0000-4000-8000-00000000dead";

it.effect.each(["account", "transfer_account", "category"] as const)(
  "enters and imports as written when a rule's template names a missing %s",
  (field) =>
    Effect.gen(function* entersAsWritten() {
      yield* ruleForEveryone({ field, value: checking, template: GONE });
      yield* ruleForEveryone({ field: "payee_name", value: "Shop" });
      const made = yield* s.call("create_transaction", {
        date: today(),
        account: checking,
        amount: -300,
        notes: "x",
      });
      expect(made.postings[0]).toMatchObject({ accountId: checking, amount: -300 });
      expect(made.payee).toBe("Shop");
      const { added } = yield* s.call("import_transactions", {
        account: savings,
        rows: [{ date: today(), amount: -400, notes: "x" }],
      });
      const imported = yield* s.call("get_transaction", { id: present(added[0]) });
      expect(imported.postings[0]).toMatchObject({ accountId: savings, amount: -400 });
      expect(imported.payee).toBe("Shop");
    }),
);
