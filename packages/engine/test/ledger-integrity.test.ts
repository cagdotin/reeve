import { Effect, Predicate } from "effect";
import { addMonths, currentMonth, today } from "@reeve/contract/rules";
import { assert, beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, writeOlderRule, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

const month = currentMonth();

const day = today();

let s: Scratch;

let checking: string;

let savings: string;

let food: string;

let general: string;

let bills: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking", balance: 100_000 })).id;
    savings = (yield* s.call("create_account", { name: "Savings", onBudget: false })).id;
    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);
    const id = (name: string) => present(categories.find((each) => each.name === name)).id;
    [food, general, bills] = [id("Food"), id("General"), id("Bills")];
  }),
);

const transfer = (extra: Partial<BookInput<"create_transaction">> = {}) =>
  s.call("create_transaction", {
    date: day,
    account: checking,
    amount: -1000,
    transferAccount: savings,
    ...extra,
  });

const twoLines = (first: string | null, second: string | null) =>
  s.call("create_transaction", {
    date: day,
    account: checking,
    amount: -600,
    splits: [
      { amount: -300, transferAccount: savings, category: first },
      { amount: -300, transferAccount: savings, category: second },
    ],
  });

const postingOn = Effect.fnUntraced(function* postingOn(id: string, account: string) {
  return (yield* s.call("get_transaction", { id })).postings.find((p) => p.accountId === account);
});

const clearAndReconcileSavings = Effect.fnUntraced(function* clearAndReconcileSavings(id: string) {
  yield* s.call("update_transaction", { id, account: savings, cleared: true });
  yield* s.call("reconcile_account", { id: savings, balance: 1000 });
});

const categoryIn = Effect.fnUntraced(function* categoryIn(category: string, at: string = month) {
  return present((yield* s.call("get_budget", { month: at })).months[0]).categories.find(
    (each) => each.id === category,
  );
});

const ruleFor = Effect.fnUntraced(function* ruleFor(payee: string, category: string) {
  return yield* s.call("create_rule", {
    conditions: [
      { op: "is", field: "payee", value: (yield* s.call("create_payee", { name: payee })).id },
    ],
    actions: [{ op: "set", field: "category", value: category }],
  });
});

describe("editing a transfer from one side", () => {
  it.effect("refuses to change the other side's reconciled amount", () =>
    Effect.gen(function* refusesToChangeTheOtherSide() {
      const { id } = yield* transfer();
      yield* clearAndReconcileSavings(id);
      yield* s.fails("update_transaction", { id, account: checking, amount: -2000 });
      expect(yield* postingOn(id, savings)).toMatchObject({
        amount: 1000,
        cleared: true,
        reconciled: true,
      });
    }),
  );

  it.effect("keeps the other side's marks when the amount stays", () =>
    Effect.gen(function* keepsTheOtherSideSMarks() {
      const { id } = yield* transfer();
      yield* clearAndReconcileSavings(id);
      yield* s.call("update_transaction", { id, account: checking, category: food });
      expect(yield* postingOn(id, savings)).toMatchObject({
        amount: 1000,
        cleared: true,
        reconciled: true,
        categoryId: food,
      });
    }),
  );

  it.effect("keeps the other side cleared when the amount changes", () =>
    Effect.gen(function* keepsTheOtherSideClearedWhen() {
      const { id } = yield* transfer();
      yield* s.call("update_transaction", { id, account: savings, cleared: true });
      yield* s.call("update_transaction", { id, account: checking, amount: -2000 });
      expect(yield* postingOn(id, savings)).toMatchObject({ amount: 2000, cleared: true });
    }),
  );

  it.effect(
    "keeps the category when edited from the off-budget side, as the web form sends it",
    () =>
      Effect.gen(function* keepsTheCategoryWhenEditedFrom() {
        const { id } = yield* transfer({ category: food });
        yield* s.call("update_transaction", {
          id,
          account: savings,
          amount: 2000,
          category: null,
          transferAccount: checking,
        });
        expect(present(yield* postingOn(id, savings)).categoryId).toBe(food);
        expect(present(yield* categoryIn(food)).spent).toBe(-2000);
      }),
  );

  it.effect("drops the category when the transfer goes somewhere else", () =>
    Effect.gen(function* dropsTheCategoryWhenTheTransfer() {
      const other = (yield* s.call("create_account", { name: "Other" })).id;
      const { id } = yield* transfer({ category: food });
      yield* s.call("update_transaction", { id, account: savings, transferAccount: other });
      expect(present(yield* postingOn(id, savings)).categoryId).toBe(null);
    }),
  );
});

describe("replacing a transaction's postings", () => {
  it.effect.each<[string, { amount: number }[]]>([
    ["no postings", []],
    ["one posting of nothing", [{ amount: 0 }]],
  ])("refuses %s", ([_name, lines]) =>
    Effect.gen(function* refuses() {
      const { id } = yield* transfer();
      yield* s.fails("update_transaction", {
        id,
        postings: lines.map((line) => ({ account: checking, ...line })),
      });
      expect((yield* s.call("get_transaction", { id })).postings).toHaveLength(2);
    }),
  );

  it.effect("refuses a category on an on-budget posting", () =>
    Effect.gen(function* refusesACategoryOnAnOn() {
      const { id } = yield* transfer();
      const failure = yield* s.fails("update_transaction", {
        id,
        postings: [
          { account: checking, amount: -1000, category: food },
          { account: savings, amount: 1000 },
        ],
      });
      expect(failure.message).toContain("off-budget");
    }),
  );

  it.effect("refuses to change a reconciled posting, and keeps it when it stays the same", () =>
    Effect.gen(function* refusesToChangeAReconciledPosting() {
      const { id } = yield* transfer();
      yield* clearAndReconcileSavings(id);
      yield* s.fails("update_transaction", {
        id,
        postings: [
          { account: checking, amount: -9999 },
          { account: savings, amount: 9999 },
        ],
      });
      yield* s.fails("update_transaction", {
        id,
        postings: [
          { account: checking, amount: -1000 },
          { account: food, amount: 1000 },
        ],
      });
      yield* s.call("update_transaction", {
        id,
        postings: [
          { account: checking, amount: -1000, memo: "same money" },
          { account: savings, amount: 1000 },
        ],
      });
      expect(yield* postingOn(id, savings)).toMatchObject({ cleared: true, reconciled: true });
    }),
  );
});

describe("deleting a reconciled transaction", () => {
  it.effect("needs confirmReconciled, also when only the other side is reconciled", () =>
    Effect.gen(function* needsConfirmreconciledAlsoWhenOnlyThe() {
      const { id } = yield* transfer();
      yield* clearAndReconcileSavings(id);
      const failure = yield* s.fails("delete_transactions", { ids: [id] });
      expect(failure.message).toContain("confirmReconciled");
      expect((yield* s.call("get_transaction", { id })).id).toBe(id);
      yield* s.call("delete_transactions", { ids: [id], confirmReconciled: true });
      yield* s.fails("get_transaction", { id });
    }),
  );

  it.effect("needs nothing for one that is not reconciled", () =>
    Effect.gen(function* needsNothingForOneThatIs() {
      const { id } = yield* transfer();
      expect((yield* s.call("delete_transactions", { ids: [id] })).deleted).toEqual([id]);
    }),
  );

  it.effect("is never done by a rule", () =>
    Effect.gen(function* isNeverDoneByARule() {
      const { id } = yield* transfer({ payee: "Broker" });
      yield* clearAndReconcileSavings(id);
      const payee = (yield* s.call("get_transaction", { id })).payeeId;
      const result = yield* s.call("apply_rules", {
        conditions: [{ op: "is", field: "payee", value: payee }],
        actions: [{ op: "delete-transaction" }],
      });
      expect(result.deleted).toEqual([]);
      expect((yield* s.call("get_transaction", { id })).id).toBe(id);
    }),
  );
});

describe("rollover", () => {
  it.effect("goes on in months past the range it was set over", () =>
    Effect.gen(function* goesOnInMonthsPastThe() {
      yield* s.call("set_carryover", { month, category: food, carryover: true });
      const { end } = (yield* s.call("get_budget", { month })).range;
      const past = addMonths(end, 1);
      expect(present(yield* categoryIn(food, past)).carryover).toBe(true);
      yield* s.call("create_transaction", {
        date: `${past}-05`,
        account: checking,
        amount: -500,
        category: food,
      });
      expect(present(yield* categoryIn(food, addMonths(end, 2))).balance).toBe(-500);
    }),
  );

  it.effect("stays off past the range after being turned off, even in a row kept out there", () =>
    Effect.gen(function* staysOffPastTheRangeAfter() {
      yield* s.call("set_carryover", { month, category: food, carryover: true });
      const { end } = (yield* s.call("get_budget", { month })).range;
      const far = addMonths(end, 2);
      yield* s.call("set_budget", { month: far, category: food, amount: 0 });
      yield* s.call("set_carryover", { month, category: food, carryover: false });
      expect(present(yield* categoryIn(food, far)).carryover).toBe(false);
      expect(present(yield* categoryIn(food, addMonths(far, 1))).carryover).toBe(false);
    }),
  );

  it.effect("starts in the month it is set, not before", () =>
    Effect.gen(function* startsInTheMonthItIs() {
      yield* s.call("set_carryover", { month, category: food, carryover: true });
      expect(present(yield* categoryIn(food, addMonths(month, -1))).carryover).toBe(false);
    }),
  );
});

describe("rules and deleted categories", () => {
  it.effect("follow a category that moves into another", () =>
    Effect.gen(function* followACategoryThatMovesInto() {
      const rule = yield* ruleFor("Rewe", food);
      yield* s.call("delete_category", { id: food, transferCategory: general });
      expect(present((yield* s.call("get_rule", { id: rule.id })).actions[0])).toMatchObject({
        value: general,
      });
      const made = yield* s.call("create_transaction", {
        date: day,
        account: checking,
        amount: -100,
        payee: "Rewe",
      });
      expect(present(made.postings[1]).accountId).toBe(general);
    }),
  );

  it.effect("go with a category deleted outright, when that is all they did", () =>
    Effect.gen(function* goWithACategoryDeletedOutright() {
      const rule = yield* ruleFor("Rewe", food);
      yield* s.call("delete_category", { id: food });
      expect((yield* s.fails("get_rule", { id: rule.id }))._tag).toBe("NotFound");
    }),
  );

  it.effect("lose a deleted category from a list, and go when it was the only one", () =>
    Effect.gen(function* loseADeletedCategoryFromA() {
      const rule = yield* s.call("create_rule", {
        conditions: [{ op: "oneOf", field: "category", value: [food, general] }],
        actions: [{ op: "set", field: "notes", value: "seen" }],
      });
      yield* s.call("delete_category", { id: food });
      expect(present((yield* s.call("get_rule", { id: rule.id })).conditions[0]).value).toEqual([
        general,
      ]);
      yield* s.call("delete_category", { id: general });
      yield* s.fails("get_rule", { id: rule.id });
    }),
  );

  it.effect("go with a deleted group they name", () =>
    Effect.gen(function* goWithADeletedGroupThey() {
      const group = yield* s.call("create_category_group", { name: "Temporary" });
      const rule = yield* s.call("create_rule", {
        conditions: [{ op: "is", field: "category_group", value: group.id }],
        actions: [{ op: "set", field: "notes", value: "seen" }],
      });
      yield* s.call("delete_category_group", { id: group.id });
      expect((yield* s.fails("get_rule", { id: rule.id }))._tag).toBe("NotFound");
    }),
  );

  it.effect(
    "do not stop transactions when a rule from an older book names a missing category",
    () =>
      Effect.gen(function* doNotStopTransactionsWhenA() {
        const rule = yield* ruleFor("Rewe", food);
        writeOlderRule((yield* s.call("get_book")).file, rule.id, [
          { op: "set", field: "category", value: "no-such-category" },
        ]);
        const made = yield* s.call("create_transaction", {
          date: day,
          account: checking,
          amount: -100,
          payee: "Rewe",
        });
        expect(made.postings).toHaveLength(2);
        const imported = yield* s.call("import_transactions", {
          account: checking,
          rows: [{ date: day, amount: -200, payee: "Rewe" }],
        });
        expect(imported).toBeDefined();
      }),
  );

  it.effect("can be undone with the category", () =>
    Effect.gen(function* canBeUndoneWithTheCategory() {
      const rule = yield* ruleFor("Rewe", food);
      yield* s.call("delete_category", { id: food, transferCategory: general });
      yield* s.call("undo");
      expect(present((yield* s.call("get_rule", { id: rule.id })).actions[0])).toMatchObject({
        value: food,
      });
    }),
  );
});

describe("a rule on a transfer entered from off budget", () => {
  it.effect("does not refuse the transfer, and leaves its category alone", () =>
    Effect.gen(function* doesNotRefuseTheTransferAnd() {
      yield* ruleFor("Broker", food);
      const made = yield* s.call("create_transaction", {
        date: day,
        account: savings,
        amount: -100,
        payee: "Broker",
        transferAccount: checking,
      });
      expect(made.postings.every((posting) => posting.categoryId === null)).toBe(true);
      expect(present(yield* categoryIn(food)).spent).toBe(0);
    }),
  );

  it.effect("does not stop apply_rules over both sides of a transfer", () =>
    Effect.gen(function* doesNotStopApplyRulesOver() {
      const rule = yield* ruleFor("Broker", food);
      const { id } = yield* transfer({ payee: "Broker", category: general });
      yield* s.call("apply_rules", { rule: rule.id });
      expect(present(yield* postingOn(id, savings)).categoryId).toBe(food);
    }),
  );

  it.effect("still refuses a category named from the off-budget side", () =>
    Effect.gen(function* stillRefusesACategoryNamedFrom() {
      const failure = yield* s.fails("create_transaction", {
        date: day,
        account: savings,
        amount: -100,
        transferAccount: checking,
        category: food,
      });
      expect(failure.message).toContain("budget account's side");
    }),
  );
});

describe("a rule and the category a person names", () => {
  it.effect("keeps the pick on a new transaction, and fills it when left out", () =>
    Effect.gen(function* keepsThePickOnANew() {
      yield* ruleFor("Rewe", food);
      const entry = { date: day, account: checking, amount: -100, payee: "Rewe" };
      const picked = yield* s.call("create_transaction", { ...entry, category: general });
      expect(present(picked.postings[1]).accountId).toBe(general);
      const left = yield* s.call("create_transaction", entry);
      expect(present(left.postings[1]).accountId).toBe(food);
    }),
  );

  it.effect("learns from picks once learning is back on, so the rule follows them", () =>
    Effect.gen(function* learnsFromPicksOnceLearningIs() {
      const rule = yield* ruleFor("Rewe", food);
      const { value: payee } = present(rule.conditions[0]);
      assert(Predicate.isString(payee), "the rule names a payee by id");
      yield* s.call("update_payee", { id: payee, learnCategories: true });
      for (let index = 0; index < 3; index += 1) {
        yield* s.call("create_transaction", {
          date: day,
          account: checking,
          amount: -100,
          payee: "Rewe",
          category: general,
        });
      }
      expect(present((yield* s.call("get_rule", { id: rule.id })).actions[0])).toMatchObject({
        value: general,
      });
    }),
  );
});

describe("learning categories", () => {
  it.effect("leaves a rule for every other payee alone", () =>
    Effect.gen(function* leavesARuleForEveryOther() {
      const x = (yield* s.call("create_payee", { name: "X" })).id;
      const rule = yield* s.call("create_rule", {
        conditions: [{ op: "isNot", field: "payee", value: x }],
        actions: [{ op: "set", field: "category", value: bills }],
        recategorize: false,
      });

      for (let index = 0; index < 3; index += 1) {
        yield* s.call("create_transaction", {
          date: day,
          account: checking,
          amount: -100,
          payee: "X",
          category: food,
        });
      }
      expect(present((yield* s.call("get_rule", { id: rule.id })).actions[0])).toMatchObject({
        value: bills,
      });
    }),
  );
});

const entry = (amount: number, extra: Partial<BookInput<"create_transaction">> = {}) =>
  s.call("create_transaction", { date: day, account: checking, amount, ...extra });

describe("merging transactions", () => {
  it.effect("refuses different amounts or accounts, as Actual", () =>
    Effect.gen(function* refusesDifferentAmountsOrAccountsAs() {
      const [a, b] = [yield* entry(-100), yield* entry(-999)];
      yield* s.fails("merge_transactions", { keep: a.id, drop: b.id });
      const other = yield* s.call("create_transaction", {
        date: day,
        account: (yield* s.call("create_account", { name: "Other" })).id,
        amount: -100,
      });
      yield* s.fails("merge_transactions", { keep: a.id, drop: other.id });
      expect((yield* s.call("get_transaction", { id: b.id })).id).toBe(b.id);
    }),
  );

  it.effect("gives an uncategorized copy the other's category", () =>
    Effect.gen(function* givesAnUncategorizedCopyTheOther() {
      const [a, b] = [yield* entry(-100), yield* entry(-100, { category: food })];
      const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(merged.postings).toHaveLength(2);
      expect(present(merged.postings[1]).accountId).toBe(food);
      expect(present(yield* categoryIn(food)).spent).toBe(-100);
    }),
  );

  it.effect("gives an uncategorized copy the other's transfer, category and all", () =>
    Effect.gen(function* givesAnUncategorizedCopyTheOther() {
      const [a, b] = [yield* entry(-1000), yield* transfer({ category: food })];
      const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(present(merged.postings.find((p) => p.accountId === savings)).categoryId).toBe(food);
      expect(merged.postings.reduce((sum, p) => sum + p.amount, 0)).toBe(0);
    }),
  );

  it.effect("gives an uncategorized off-budget copy the other's transfer, category and all", () =>
    Effect.gen(function* givesAnOffBudgetCopyTheTransfer() {
      const [a, b] = [
        yield* entry(1000, { account: savings }),
        yield* transfer({ category: food }),
      ];
      yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(food);
      expect(present(yield* postingOn(a.id, checking)).categoryId).toBe(null);
      expect(present(yield* categoryIn(food)).spent).toBe(-1000);
      yield* s.call("undo");
      expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(null);
      expect(yield* s.call("get_transaction", { id: b.id })).toEqual(b);
      expect(present(yield* categoryIn(food)).spent).toBe(-1000);
      yield* s.call("redo");
      expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(food);
    }),
  );

  it.effect("gives an uncategorized off-budget copy the category of the split line it is", () =>
    Effect.gen(function* givesAnOffBudgetCopyTheSplitLine() {
      const pension = (yield* s.call("create_account", { name: "Pension", onBudget: false })).id;
      const a = yield* entry(600, { account: savings });
      const b = yield* entry(-1000, {
        splits: [
          { amount: -600, transferAccount: savings, category: food },
          { amount: -300, transferAccount: pension, category: bills },
          { amount: -100, category: general },
        ],
      });
      yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(food);
      expect(present(yield* postingOn(a.id, pension)).categoryId).toBe(bills);
      expect(present(yield* categoryIn(food)).spent).toBe(-600);
      expect(present(yield* categoryIn(general)).spent).toBe(-100);
    }),
  );

  it.effect(
    "leaves behind a category that counts nowhere since the account joined the budget",
    () =>
      Effect.gen(function* leavesACategoryThatCountsNowhere() {
        const a = yield* entry(1000, { account: savings });
        const b = yield* transfer({ category: food });
        yield* s.call("update_account", { id: savings, onBudget: true });
        yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
        expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(null);
        expect(present(yield* postingOn(a.id, checking)).amount).toBe(-1000);
      }),
  );

  it.effect("puts no transfer category on an off-budget copy with a category of its own", () =>
    Effect.gen(function* putsNoCategoryBesideItsOwn() {
      const [a, b] = [
        yield* entry(1000, { account: savings, category: general }),
        yield* transfer({ category: food }),
      ];
      const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(merged.postings.map((each) => [each.accountId, each.categoryId])).toEqual([
        [savings, null],
        [general, null],
      ]);
    }),
  );

  it.effect("keeps a transfer's category over an uncategorized or another category's copy", () =>
    Effect.gen(function* keepsATransferCategory() {
      const keep = (yield* transfer({ category: food })).id;
      const copies = [
        yield* entry(1000, { account: savings }),
        yield* entry(-1000),
        yield* transfer({ category: general }),
      ];
      for (const { id: drop } of copies) {
        yield* s.call("merge_transactions", { keep, drop });
        expect(present(yield* postingOn(keep, savings)).categoryId).toBe(food);
      }
      expect(present(yield* categoryIn(food)).spent).toBe(-1000);
    }),
  );

  it.effect.each(["budget", "off-budget"] as const)(
    "gives a transfer the category only its other copy has, merged from the %s side",
    (side) =>
      Effect.gen(function* givesATransferItsCopysCategory() {
        const copy = Effect.fnUntraced(function* copyOfTheTransfer(category: string | null) {
          const { id } = yield* side === "budget"
            ? transfer()
            : entry(1000, { account: savings, transferAccount: checking });
          if (category !== null) {
            yield* s.call("update_transaction", { id, account: checking, category });
          }
          return { id };
        });
        const [a, b] = [yield* copy(null), yield* copy(food)];
        const dropped = yield* s.call("get_transaction", { id: b.id });
        const kept = yield* s.call("get_transaction", { id: a.id });
        const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
        expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(food);
        expect(present(yield* postingOn(a.id, checking)).categoryId).toBe(null);
        expect(merged.postings.reduce((sum, p) => sum + p.amount, 0)).toBe(0);
        expect(present(yield* categoryIn(food)).spent).toBe(-1000);
        yield* s.call("undo");
        expect(yield* s.call("get_transaction", { id: a.id })).toEqual(kept);
        expect(yield* s.call("get_transaction", { id: b.id })).toEqual(dropped);
      }),
  );

  it.effect("gives each line of a split transfer the category its copy's line has", () =>
    Effect.gen(function* givesSplitLinesTheirCategories() {
      const pension = (yield* s.call("create_account", { name: "Pension", onBudget: false })).id;
      const copy = (first: string | null, second: string | null) =>
        entry(-900, {
          splits: [
            { amount: -600, transferAccount: savings, category: first },
            { amount: -300, transferAccount: pension, category: second },
          ],
        });
      const [a, b] = [yield* copy(null, general), yield* copy(food, bills)];
      yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(food);
      expect(present(yield* postingOn(a.id, pension)).categoryId).toBe(general);
    }),
  );

  it.effect.each([
    { other: "none", expected: ["none", "food"] },
    { other: "bills", expected: ["bills", "food"] },
  ] as const)(
    "counts a category once between two lines alike, when the other copy's second line has $other",
    ({ other, expected }) =>
      Effect.gen(function* countsACategoryOnce() {
        const ids = { none: null, food, bills };
        const [a, b] = [yield* twoLines(null, food), yield* twoLines(food, ids[other])];
        const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
        expect(
          merged.postings.filter((p) => p.accountId === savings).map((p) => p.categoryId),
        ).toEqual(expected.map((name) => ids[name]));
      }),
  );

  it.effect("takes no category from a copy that no longer touches the budget", () =>
    Effect.gen(function* takesNoStaleCategory() {
      const cash = (yield* s.call("create_account", { name: "Cash" })).id;
      const a = yield* transfer();
      const b = yield* transfer({ account: cash, category: food });
      yield* s.call("update_account", { id: cash, onBudget: false });
      yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(present(yield* postingOn(a.id, savings)).categoryId).toBe(null);
      expect(present(yield* categoryIn(food)).spent).toBe(0);
    }),
  );

  it.effect.each([true, false])(
    "gives no category to a transfer with both accounts on budget: %s, or both off",
    (onBudget) =>
      Effect.gen(function* givesNoCategoryThatCountsNowhere() {
        const [a, b] = [yield* transfer(), yield* transfer({ category: food })];
        yield* s.call("update_account", { id: onBudget ? savings : checking, onBudget });
        const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
        expect(merged.postings.map((each) => each.categoryId)).toEqual([null, null]);
        expect(merged.postings.reduce((sum, p) => sum + p.amount, 0)).toBe(0);
      }),
  );

  it.effect("keeps the kept category when both have one", () =>
    Effect.gen(function* keepsTheKeptCategoryWhenBoth() {
      const [a, b] = [
        yield* entry(-100, { category: general }),
        yield* entry(-100, { category: food }),
      ];
      const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(present(merged.postings[1]).accountId).toBe(general);
    }),
  );

  it.effect("keeps what the dropped copy reconciled", () =>
    Effect.gen(function* keepsWhatTheDroppedCopyReconciled() {
      const [a, b] = [yield* entry(-100), yield* entry(-100, { cleared: true })];
      const { cleared } = present((yield* s.call("list_accounts")).find((x) => x.id === checking));
      yield* s.call("reconcile_account", { id: checking, balance: cleared });
      const merged = yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
      expect(merged.postings[0]).toMatchObject({ cleared: true, reconciled: true });
    }),
  );
});
