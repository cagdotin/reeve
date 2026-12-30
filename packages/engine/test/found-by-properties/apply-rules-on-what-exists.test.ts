import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { RuleCondition, RuleAction, Scratch } from "../helpers.ts";

let s: Scratch;

let checking: string;

let card: string;

let savings: string;

let food: string;

let bills: string;

const date = today();

const everything: RuleCondition[] = [{ op: "is", field: "date", value: date }];

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking" })).id;
    card = (yield* s.call("create_account", { name: "Card" })).id;
    savings = (yield* s.call("create_account", { name: "Savings", onBudget: false })).id;

    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);

    food = present(categories.find((each) => each.name === "Food")).id;
    bills = present(categories.find((each) => each.name === "Bills")).id;
  }),
);

const rule = (actions: readonly RuleAction[]) =>
  s.call("create_rule", { conditions: everything, actions, recategorize: false });

it.effect("reports no change for a category a transfer within the budget cannot carry", () =>
  Effect.gen(function* reportsNoChangeForACategory() {
    yield* rule([{ op: "set", field: "category", value: food }]);

    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -100,
      transferAccount: card,
    });

    const { updated } = yield* s.call("apply_rules", { ids: [id] });
    expect(updated).toEqual([]);
  }),
);

it.effect("takes no undo step for a category a transfer within the budget cannot carry", () =>
  Effect.gen(function* takesNoUndoStepForA() {
    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -100,
      transferAccount: card,
    });

    const made = yield* rule([{ op: "set", field: "category", value: food }]);
    yield* s.call("apply_rules", { ids: [id] });
    yield* s.call("undo");
    const rules = yield* s.call("list_rules");
    expect(rules.map((each) => each.id)).not.toContain(made.id);
  }),
);

it.effect("reports no change when the two sides of a transfer come out as they were", () =>
  Effect.gen(function* reportsNoChangeWhenTheTwo() {
    const [rewe, aldi] = [
      (yield* s.call("create_payee", { name: "Rewe" })).id,
      (yield* s.call("create_payee", { name: "Aldi" })).id,
    ];

    yield* s.call("create_rule", {
      stage: "pre",
      conditions: everything,
      actions: [{ op: "set", field: "payee", value: rewe }],
      recategorize: false,
    });
    yield* s.call("create_rule", {
      conditions: [{ op: "gt", field: "amount", value: 0 }],
      actions: [{ op: "set", field: "payee", value: aldi }],
      recategorize: false,
    });

    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -100,
      transferAccount: savings,
    });

    yield* s.call("apply_rules", { ids: [id] });
    const again = yield* s.call("apply_rules", { ids: [id] });
    expect(again.updated).toEqual([]);
  }),
);

it.effect("leaves a transfer's account when a rule moves it onto the other side", () =>
  Effect.gen(function* leavesATransferSAccountWhen() {
    yield* rule([{ op: "set", field: "account", value: checking }]);

    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -100,
      transferAccount: card,
    });

    yield* s.call("apply_rules", { ids: [id] });
    const { postings } = yield* s.call("get_transaction", { id });
    expect(postings.map((each) => each.accountId)).toEqual([checking, card]);
  }),
);

it.effect("leaves a split's amount when a rule's does not fit its lines, and does the rest", () =>
  Effect.gen(function* leavesASplitSAmountWhen() {
    yield* rule([
      { op: "set", field: "amount", value: -999 },
      { op: "set", field: "notes", value: "seen" },
    ]);

    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -300,
      splits: [
        { amount: -100, category: food },
        { amount: -200, category: bills },
      ],
    });

    yield* s.call("apply_rules", { ids: [id] });
    const { notes, postings } = yield* s.call("get_transaction", { id });
    expect(notes).toBe("seen");
    expect(present(postings[0]).amount).toBe(-300);
  }),
);

it.effect("leaves a reconciled amount when a rule changes it", () =>
  Effect.gen(function* leavesAReconciledAmountWhenA() {
    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -300,
      cleared: true,
    });

    yield* s.call("reconcile_account", { id: checking, balance: -300 });
    yield* rule([{ op: "set", field: "amount", value: -999 }]);
    yield* s.call("apply_rules", { ids: [id] });
    expect(present((yield* s.call("get_transaction", { id })).postings[0]).amount).toBe(-300);
  }),
);

const splitInTwo: RuleAction[] = [
  { op: "set-split-amount", splitIndex: 1, method: "fixed-percent", value: 50 },
  { op: "set-split-amount", splitIndex: 2, method: "remainder" },
];

it.effect("runs on the side left when rules on the other side moved a transfer off it", () =>
  Effect.gen(function* runsOnTheSideLeftWhen() {
    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -100,
      transferAccount: card,
    });

    yield* rule(splitInTwo);
    yield* s.call("apply_rules", { ids: [id] });
    const { postings } = yield* s.call("get_transaction", { id });
    expect(postings).toHaveLength(3);
  }),
);

it.effect("keeps a split's lines when a rule that splits meets it", () =>
  Effect.gen(function* keepsASplitSLinesWhen() {
    const { id } = yield* s.call("create_transaction", {
      date,
      account: checking,
      amount: -300,
      payee: "Rewe",
      splits: [
        { amount: -100, category: food },
        { amount: -200, category: bills },
      ],
    });

    yield* rule(splitInTwo);
    const before = yield* s.call("get_transaction", { id });
    const { updated } = yield* s.call("apply_rules", { ids: [id] });
    expect(updated).toEqual([]);
    expect(yield* s.call("get_transaction", { id })).toEqual(before);
  }),
);
