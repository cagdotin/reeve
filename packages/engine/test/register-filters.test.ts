import { Effect } from "effect";
import { currentMonth, firstDay } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const day = firstDay(currentMonth());

const setup = Effect.fnUntraced(function* setup() {
  const book = (yield* s.call("create_book", { name: "Test" })).id;
  const groups = yield* s.call("list_categories", { book });
  const food = present(present(groups[0]).categories.find((c) => c.name === "Food")).id;
  const bills = present(present(groups[0]).categories.find((c) => c.name === "Bills")).id;
  const checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
  const card = (yield* s.call("create_account", { book, name: "Card", type: "liability" })).id;

  const add = (account: string, payee: string, category: string, cleared = false) =>
    s.call("create_transaction", {
      book,
      account,
      date: day,
      amount: -100,
      payee,
      category,
      cleared,
    });

  yield* add(checking, "Grocer", food, true);
  yield* add(checking, "Power Co", bills);
  yield* add(card, "Bakery", food);

  const payees = new Map(
    (yield* s.call("list_payees", { book })).map((p) => [p.name, p.id] as const),
  );

  const payeesOf = Effect.fnUntraced(function* payeesOf(
    input: Partial<BookInput<"list_transactions">>,
  ) {
    return (yield* s.call("list_transactions", { book, ...input })).rows
      .map((r) => r.payee)
      .toSorted((a, b) => String(a).localeCompare(String(b)));
  });

  return { book, food, bills, checking, card, payees, payeesOf };
});

describe("register filters", () => {
  it.effect(
    "matches any of the given accounts, categories and payees, and all filters together",
    () =>
      Effect.gen(function* matchesAnyOfTheGivenAccounts() {
        const { food, bills, checking, card, payees, payeesOf } = yield* setup();
        expect(yield* payeesOf({ accounts: [checking, card] })).toEqual([
          "Bakery",
          "Grocer",
          "Power Co",
        ]);
        expect(yield* payeesOf({ categories: [food] })).toEqual(["Bakery", "Grocer"]);
        expect(yield* payeesOf({ categories: [food, bills] })).toEqual([
          "Bakery",
          "Grocer",
          "Power Co",
        ]);
        expect(
          yield* payeesOf({
            payees: [present(payees.get("Grocer")), present(payees.get("Power Co"))],
          }),
        ).toEqual(["Grocer", "Power Co"]);
        expect(yield* payeesOf({ categories: [food], accounts: [card] })).toEqual(["Bakery"]);
        expect(yield* payeesOf({ categories: [] })).toEqual([]);
      }),
  );

  it.effect("filters by status", () =>
    Effect.gen(function* filtersByStatus() {
      const { book, checking, payeesOf } = yield* setup();
      expect(yield* payeesOf({ status: ["cleared"] })).toEqual(["Grocer"]);
      expect(yield* payeesOf({ status: ["uncleared"] })).toEqual(["Bakery", "Power Co"]);
      yield* s.call("reconcile_account", { book, id: checking, balance: -100 });
      expect(yield* payeesOf({ status: ["reconciled"] })).toEqual(["Grocer"]);
      expect(yield* payeesOf({ status: ["cleared"] })).toEqual([]);
      expect(yield* payeesOf({ status: ["cleared", "reconciled"] })).toEqual(["Grocer"]);
    }),
  );
});
