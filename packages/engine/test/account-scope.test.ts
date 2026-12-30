import { Effect } from "effect";
import { addDays, today } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, inBook, present } from "./helpers.ts";
import type { BookInput, RuleCondition, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let checking: string;

let card: string;

let savings: string;

let old: string;

let food: string;

let bills: string;

const yesterday = addDays(today(), -1);

const soon = addDays(today(), 3);

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;

    const account = Effect.fnUntraced(function* account(
      name: string,
      more: Partial<BookInput<"create_account">> = {},
    ) {
      return (yield* s.call("create_account", { book, name, ...more })).id;
    });

    checking = yield* account("Checking");
    card = yield* account("Card");
    savings = yield* account("Savings", { onBudget: false });
    old = yield* account("Old");
    const groups = yield* s.call("list_categories", { book });

    const named = (name: string) =>
      present(present(groups[0]).categories.find((c) => c.name === name)).id;

    food = named("Food");
    bills = named("Bills");
  }),
);

const call = inBook(
  () => s,
  () => book,
);

const spend = (account: string, payee: string, amount: number, category = food) =>
  call("create_transaction", { account, date: yesterday, amount, payee, category });

const names = (rows: readonly { readonly name: string | null }[]) =>
  rows.map((row) => row.name ?? "").toSorted((a, b) => a.localeCompare(b));

describe("every overview takes a scope", () => {
  it.effect(
    "rejects an account that does not exist, and leaves a call without a scope as it was",
    () =>
      Effect.gen(function* rejectsAnAccountThatDoesNot() {
        yield* spend(checking, "Shop", -1000);

        for (const name of ["schedule_activity", "payee_activity", "rule_activity"]) {
          expect((yield* s.fails(name, { book, account: "nope" }))._tag).toBe("NotFound");
        }

        const whole = yield* call("payee_activity");
        expect(whole.summary.transactions).toBe(1);
        expect(yield* call("payee_activity", { account: card })).toMatchObject({
          total: 0,
          payees: [],
          earliest: null,
        });
      }),
  );
});

describe("payee_activity", () => {
  beforeEach(() =>
    Effect.gen(function* setUp() {
      yield* spend(checking, "Shop", -1000);
      yield* spend(checking, "Shop", -2500, bills);
      yield* spend(card, "Shop", -400);
      yield* spend(card, "Cafe", -700);
      yield* spend(savings, "Broker", -900);
      yield* call("create_payee", { name: "Unused" });
    }),
  );

  it.effect("counts only the scope's transactions, as its postings add up", () =>
    Effect.gen(function* countsOnlyTheScopeSTransactions() {
      const overview = yield* call("payee_activity", { account: checking });
      expect(names(overview.payees)).toEqual(["Shop"]);
      const [shop] = overview.payees;
      expect(overview.total).toBe(1);
      expect(present(shop).transactionCount).toBe(2);
      expect(present(shop).rangeTransactions).toBe(2);
      expect(present(shop).rangeSpent, "the 4.00 on Card is another account's").toBe(1000 + 2500);
      expect(
        present(shop)
          .categories.map((each: { id: string }) => each.id)
          .toSorted(),
      ).toEqual([food, bills].toSorted());
      expect(overview.summary).toMatchObject({ payees: 1, transactions: 2, spent: 3500 });

      const postings = yield* call("list_transactions", {
        account: checking,
        payees: [present(shop).id],
      });

      const fromRegister = postings.rows.reduce(
        (sum: number, row: { amount: number }) => sum - row.amount,
        0,
      );

      expect(present(shop).rangeSpent, "the tile is what the register shows for that payee").toBe(
        fromRegister,
      );
    }),
  );

  it.effect("groups by budget and off budget, and only the whole book holds unused payees", () =>
    Effect.gen(function* groupsByBudgetAndOffBudget() {
      const budget = yield* call("payee_activity", { onBudget: true });
      expect(names(budget.payees)).toEqual(["Cafe", "Shop"]);
      expect(budget.summary.spent).toBe(1000 + 2500 + 400 + 700);
      expect(budget.attention.unused).toBe(0);

      const off = yield* call("payee_activity", { onBudget: false });
      expect(names(off.payees)).toEqual(["Broker"]);

      const whole = yield* call("payee_activity");
      expect(names(whole.payees)).toEqual(["Broker", "Cafe", "Shop", "Unused"]);
      expect(whole.attention.unused).toBe(1);
      expect(present(whole.payees.find((each) => each.name === "Shop")).transactionCount).toBe(3);
    }),
  );

  it.effect("keeps a closed account's past under its group, as the register does", () =>
    Effect.gen(function* keepsAClosedAccountSPast() {
      yield* spend(old, "Gone", -300);
      yield* call("close_account", { id: old, transferAccount: card });
      const budget = yield* call("payee_activity", { onBudget: true });
      expect(names(budget.payees)).toContain("Gone");
    }),
  );
});

const schedule = (name: string, account?: string, amount = -1000) => {
  const floating = { name, amountOp: "is", amount, date: soon } as const;

  return call("create_schedule", account === undefined ? floating : { ...floating, account });
};

describe("schedule_activity", () => {
  beforeEach(() =>
    Effect.gen(function* setUp() {
      yield* schedule("Rent", checking, -50_000);
      yield* schedule("Fee", card, -500);
      yield* schedule("Interest", savings, 700);
      yield* schedule("Floating");
    }),
  );

  it.effect("lists what posts to the scope, and says how many have no account", () =>
    Effect.gen(function* listsWhatPostsToTheScope() {
      const overview = yield* call("schedule_activity", { account: checking });
      expect(names(overview.schedules)).toEqual(["Rent"]);
      expect(overview.noAccount).toBe(1);

      const month = overview.months.find(
        (each: { month: string }) => each.month === soon.slice(0, 7),
      );

      expect(present(month).out, "only Rent counts toward what the month holds").toBe(50_000);
      expect(present(month).in).toBe(0);

      expect(names((yield* call("schedule_activity", { onBudget: true })).schedules)).toEqual([
        "Fee",
        "Rent",
      ]);
      expect(names((yield* call("schedule_activity", { onBudget: false })).schedules)).toEqual([
        "Interest",
      ]);
      expect(names((yield* call("schedule_activity")).schedules)).toEqual([
        "Fee",
        "Floating",
        "Interest",
        "Rent",
      ]);
    }),
  );

  it.effect("shows a closed account's schedule on that account alone", () =>
    Effect.gen(function* showsAClosedAccountSSchedule() {
      yield* schedule("Stopped", old);
      yield* spend(old, "Gone", -300);
      yield* call("close_account", { id: old, transferAccount: card });
      expect(names((yield* call("schedule_activity", { onBudget: true })).schedules)).toEqual([
        "Fee",
        "Rent",
      ]);
      expect(names((yield* call("schedule_activity", { account: old })).schedules)).toEqual([
        "Stopped",
      ]);
    }),
  );

  it.effect("finds new schedules only on the scope's accounts", () =>
    Effect.gen(function* findsNewSchedulesOnlyOnThe() {
      for (const months of [1, 2, 3, 4]) {
        const date = addDays(today(), -30 * months);
        yield* call("create_transaction", { account: card, date, amount: -999, payee: "Gym" });
      }

      const found = yield* call("find_schedules");
      expect(found.some((each) => each.accountId === card)).toBe(true);
      expect(yield* call("find_schedules", { account: checking })).toEqual([]);
      expect(
        (yield* call("find_schedules", { account: card })).map((each) => each.accountId),
      ).toEqual(found.map(() => card));
    }),
  );
});

const textOf = (value: string): RuleCondition => ({ field: "imported_payee", op: "is", value });

const accountCondition = (op: RuleCondition["op"], value: string | null): RuleCondition => ({
  field: "account",
  op,
  value,
});

describe("rule_activity", () => {
  const rule = Effect.fnUntraced(function* rule(
    conditions: readonly RuleCondition[],
    conditionsOp: "and" | "or" = "and",
  ) {
    return (yield* call("create_rule", {
      conditions,
      conditionsOp,
      actions: [{ op: "set", field: "notes", value: "seen" }],
      recategorize: false,
    })).id;
  });

  it.effect("keeps rules that can act on the scope, and counts matches there alone", () =>
    Effect.gen(function* keepsRulesThatCanActOn() {
      const shop = (yield* call("create_payee", { name: "Shop" })).id;
      const named = yield* rule([accountCondition("is", checking)]);
      const elsewhere = yield* rule([accountCondition("is", card)]);
      const not = yield* rule([accountCondition("isNot", checking)]);
      const everywhere = yield* rule([{ field: "payee", op: "is", value: shop }]);
      const either = yield* rule([accountCondition("is", card), textOf("x")], "or");
      const budget = yield* rule([accountCondition("onBudget", null)]);
      yield* spend(checking, "Shop", -1000);
      yield* spend(card, "Shop", -400);
      yield* spend(card, "Shop", -300);

      const overview = yield* call("rule_activity", { account: checking });
      const byId = new Map(overview.rules.map((each) => [each.id, each]));
      expect(byId.has(named)).toBe(true);
      expect(byId.has(elsewhere), "a rule on Card alone cannot act on Checking").toBe(false);
      expect(byId.has(not), "a rule excluding Checking cannot act on it").toBe(false);
      expect(byId.has(budget), "Checking is on budget").toBe(true);
      expect(byId.get(named)).toMatchObject({ everyAccount: false, matches: 1, totalMatches: 1 });
      expect(byId.get(everywhere), "1 of Shop's 3 is on Checking").toMatchObject({
        everyAccount: true,
        matches: 1,
        totalMatches: 1,
      });
      expect(byId.get(either), "with or, another condition can still match").toMatchObject({
        everyAccount: true,
      });
      expect(overview.summary).toMatchObject({ transactions: 1, covered: 1 });

      const whole = yield* call("rule_activity");
      expect(present(whole.rules.find((each) => each.id === everywhere)).totalMatches).toBe(3);
      expect(whole.summary.transactions).toBe(3);
      expect(
        (yield* call("rule_activity", { onBudget: false })).rules.map((each) => each.id),
      ).toEqual(expect.not.arrayContaining([budget, named]));
    }),
  );

  it.effect("does not call a rule quiet for matching only on other accounts", () =>
    Effect.gen(function* doesNotCallARuleQuiet() {
      const shop = (yield* call("create_payee", { name: "Shop" })).id;
      const id = yield* rule([{ field: "payee", op: "is", value: shop }]);
      yield* spend(card, "Shop", -400);

      const here = (yield* call("rule_activity", { account: checking })).rules.find(
        (each) => each.id === id,
      );

      expect(here).toMatchObject({ totalMatches: 0, everyAccount: true });
      expect(present(here).problems.quiet).toBe(false);
    }),
  );

  it.effect("names only the scope's payees as worth a rule", () =>
    Effect.gen(function* namesOnlyTheScopeSPayees() {
      for (const amount of [-100, -200]) {
        yield* call("create_transaction", {
          account: card,
          date: yesterday,
          amount,
          payee: "Often",
        });
      }

      expect((yield* call("rule_activity", { account: checking })).suggestionCount).toBe(0);
      expect((yield* call("rule_activity", { account: card })).suggestionCount).toBe(1);
    }),
  );
});
