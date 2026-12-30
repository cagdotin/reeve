import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, inBook, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

describe("After a rename, merge or rename rule, today's category rules fill in uncategorized transactions; pending_rule_categories and apply_rule_categories do the same on request (docs/rules/rules-and-payees.md).", () => {
  let s: Scratch;

  let book: string;

  let checking: string;

  let food: string;

  let general: string;

  let spar: string;

  beforeEach(() =>
    Effect.gen(function* setUp() {
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
      const groups = yield* s.call("list_categories", { book });

      const named = (name: string) =>
        present(present(groups[0]).categories.find((c) => c.name === name)).id;

      food = named("Food");
      general = named("General");
      spar = (yield* s.call("create_payee", { book, name: "Spar" })).id;
      yield* call("create_rule", {
        conditions: [{ field: "payee", op: "oneOf", value: [spar] }],
        actions: [{ op: "set", field: "category", value: food }],
      });
    }),
  );

  const call = inBook(
    () => s,
    () => book,
  );

  const categoryOf = Effect.fnUntraced(function* categoryOf(id: string) {
    const tx = yield* call("get_transaction", { id });
    const other = tx.postings.find((p) => p.accountId !== checking);
    const groups = yield* call("list_categories");

    const known = groups
      .flatMap((g) => g.categories)
      .some((c) => c.id === present(other).accountId);

    return known ? present(other).accountId : null;
  });

  const imported = Effect.fnUntraced(function* imported(
    importedId: string,
    amount: BookInput<"create_transaction">["amount"] = -970,
  ) {
    yield* call("import_transactions", {
      account: checking,
      rows: [{ date: "2026-11-10", amount, payee: "Spar Dankt 4802", importedId }],
    });
    const page = yield* call("list_transactions", { account: checking });

    return present(page.rows.find((row) => row.amount === amount)).transactionId;
  });

  const payeeId = Effect.fnUntraced(function* payeeId(name: string) {
    return present((yield* call("list_payees")).find((p) => p.name === name)).id;
  });

  describe("following a payee rename", () => {
    it.effect("categorizes a renamed payee's uncategorized transactions by its rules", () =>
      Effect.gen(function* categorizesARenamedPayeeSUncategorized() {
        const id = yield* imported("a");
        expect(
          yield* categoryOf(id),
          "An imported transaction from the bank's Spar Dankt 4802, uncategorized: no rule named it.",
        ).toBe(null);
        yield* call("create_rule", {
          conditions: [{ field: "payee_name", op: "is", value: "Spar Supermarkt" }],
          actions: [{ op: "set", field: "category", value: food }],
        });
        expect(
          yield* categoryOf(id),
          "A rename keeps the payee's id, so what holds after it is a rule reading the name.",
        ).toBe(null);
        yield* call("update_payee", {
          id: yield* payeeId("Spar Dankt 4802"),
          name: "Spar Supermarkt",
        });
        expect(yield* categoryOf(id), "the renamed payee's rule matches").toBe(food);
      }),
    );

    it.effect("categorizes the transactions a merge moves, and only the uncategorized ones", () =>
      Effect.gen(function* categorizesTheTransactionsAMergeMoves() {
        const id = yield* imported("a");
        const byHand = yield* imported("b", -500);
        yield* call("update_transaction", { id: byHand, account: checking, category: general });
        yield* call("merge_payees", { target: spar, merge: [yield* payeeId("Spar Dankt 4802")] });
        expect(yield* categoryOf(id)).toBe(food);
        expect(yield* categoryOf(byHand), "a category set by hand stays").toBe(general);
        expect((yield* call("undo")).done).toBe(true);
        expect(yield* categoryOf(id), "merge and categorizing are one undo step").toBe(null);
      }),
    );

    it.effect("categorizes what a new rename rule matches, writing only the category", () =>
      Effect.gen(function* categorizesWhatANewRenameRule() {
        const id = yield* imported("a");
        const byHand = yield* imported("b", -500);
        yield* call("update_transaction", { id: byHand, account: checking, category: general });

        const rule = yield* call("create_payee_rename_rule", {
          fromNames: ["Spar Dankt 4802"],
          to: spar,
        });

        expect(rule.categorized).toEqual([id]);
        expect(yield* categoryOf(id), "the category rule holds once renamed").toBe(food);
        expect(yield* categoryOf(byHand), "a category set by hand stays").toBe(general);
        expect((yield* call("get_transaction", { id })).payee, "the payee is left for apply").toBe(
          "Spar Dankt 4802",
        );
        expect((yield* call("undo")).done).toBe(true);
        expect(yield* categoryOf(id), "rule and categorizing are one undo step").toBe(null);
      }),
    );
  });

  describe("applying a rule's actions", () => {
    it.effect("categorizes what the rule renames", () =>
      Effect.gen(function* categorizesWhatTheRuleRenames() {
        const id = yield* imported("a");

        const applied = yield* call("apply_rules", {
          ids: [id],
          actions: [{ op: "set", field: "payee", value: spar }],
        });

        expect(applied.updated.map((tx) => tx.id)).toEqual([id]);
        expect((yield* call("get_transaction", { id })).payee).toBe("Spar");
        expect(yield* categoryOf(id), "the renamed payee's category rule holds").toBe(food);
      }),
    );
  });

  describe("rules that match but are not applied", () => {
    it.effect(
      "lists uncategorized transactions a rule would categorize, and applies them in one step",
      () =>
        Effect.gen(function* listsUncategorizedTransactionsARuleWould() {
          const one = yield* imported("a");
          const two = yield* imported("b", -500);
          const byHand = yield* imported("c", -300);
          yield* call("update_transaction", { id: byHand, account: checking, category: general });
          yield* call("update_transactions", { ids: [one, two, byHand], payee: "Spar" });
          expect(yield* categoryOf(one), "a bulk payee edit does not run rules").toBe(null);

          const pending = yield* call("pending_rule_categories", { account: checking });
          expect(pending.transactions.map((each) => each.id).toSorted()).toEqual(
            [one, two].toSorted(),
          );
          expect(pending.transactions.every((each) => each.category === food)).toBe(true);

          const applied = yield* call("apply_rule_categories", { account: checking });
          expect(applied.categorized.toSorted()).toEqual([one, two].toSorted());
          expect(yield* categoryOf(one)).toBe(food);
          expect(yield* categoryOf(byHand)).toBe(general);
          expect((yield* call("pending_rule_categories", {})).transactions).toEqual([]);

          expect((yield* call("undo")).done).toBe(true);
          expect(yield* categoryOf(one)).toBe(null);
          expect(yield* categoryOf(two), "applying is one undo step").toBe(null);
        }),
    );

    it.effect("leaves off-budget accounts out", () =>
      Effect.gen(function* leavesOffBudgetAccountsOut() {
        const savings = yield* call("create_account", { name: "Savings", onBudget: false });
        yield* call("create_transaction", {
          account: savings.id,
          date: "2026-11-10",
          amount: -100,
          payee: "Spar",
        });
        expect((yield* call("pending_rule_categories", {})).transactions).toEqual([]);
      }),
    );
  });
});
