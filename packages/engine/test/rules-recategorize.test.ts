import "./purchases-on.ts";
import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, inBook, present } from "./helpers.ts";
import type { BookInput, RuleAction, RuleCondition, Scratch } from "./helpers.ts";

const setCategory = (value: string): RuleAction => ({ op: "set", field: "category", value });

const payeeIs = (payee: string): RuleCondition[] => [{ field: "payee", op: "is", value: payee }];

describe("A rule's category goes on the existing transactions it matches when the rule is created with one or its category changes (docs/rules/rules-and-payees.md).", () => {
  let s: Scratch;
  let book: string;
  let checking: string;
  let food: string;
  let bills: string;
  let general: string;
  let lidl: string;
  let aldi: string;
  beforeEach(() =>
    Effect.gen(function* setUp() {
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
      const groups = yield* s.call("list_categories", { book });
      const named = (name: string) =>
        present(present(groups[0]).categories.find((c) => c.name === name)).id;
      food = named("Food");
      bills = named("Bills");
      general = named("General");
      lidl = (yield* s.call("create_payee", { book, name: "Lidl" })).id;
      aldi = (yield* s.call("create_payee", { book, name: "Aldi" })).id;
    }),
  );

  const call = inBook(
    () => s,
    () => book,
  );

  const spend = (input: Partial<BookInput<"create_transaction">> = {}) =>
    call("create_transaction", {
      account: checking,
      date: "2026-10-10",
      amount: -1000,
      payee: "Lidl",
      ...input,
    });

  const categoryOf = Effect.fnUntraced(function* categoryOf(id: string) {
    const tx = yield* call("get_transaction", { id });
    return tx.postings.length === 2 ? present(tx.postings[1]).accountId : undefined;
  });

  const spendByHand = Effect.fnUntraced(function* spendByHand(
    category: string,
    input: Partial<BookInput<"create_transaction">> = {},
  ) {
    const tx = yield* spend(input);
    yield* call("update_transaction", { id: tx.id, account: checking, category });
    return tx;
  });

  describe("recategorizing on create_rule", () => {
    it.effect("sets a new rule's category on the transactions it matches", () =>
      Effect.gen(function* setsANewRuleSCategory() {
        const a = yield* spend({ category: general });
        const b = yield* spend({ date: "2026-09-01" });
        const other = yield* spend({ payee: "Aldi", category: general });
        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
        });

        expect(
          new Set(rule.recategorized),
          "A transaction categorized by hand, after the rules that ran when it was added.",
        ).toEqual(new Set([a.id, b.id]));
        expect(yield* categoryOf(a.id)).toBe(food);
        expect(yield* categoryOf(b.id)).toBe(food);
        expect(yield* categoryOf(other.id)).toBe(general);
      }),
    );

    it.effect("does not list a transaction that already has the category", () =>
      Effect.gen(function* doesNotListATransactionThat() {
        yield* spend({ category: food });
        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
        });
        expect(rule.recategorized).toEqual([]);
      }),
    );

    it.effect("changes only the category, never the rule's other actions", () =>
      Effect.gen(function* changesOnlyTheCategoryNeverThe() {
        const tx = yield* spend({ category: general, notes: "weekly", cleared: true });
        yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [
            { op: "set", field: "notes", value: "rule notes" },
            { op: "set", field: "payee", value: aldi },
            { op: "set", field: "amount", value: -5 },
            { op: "set", field: "date", value: "2020-01-01" },
            { op: "set", field: "cleared", value: false },
            { op: "append-notes", value: "!" },
            setCategory(food),
          ],
        });
        const after = yield* call("get_transaction", { id: tx.id });
        expect(after).toMatchObject({
          date: tx.date,
          payee: "Lidl",
          notes: "weekly",
          importedPayee: tx.importedPayee,
          scheduleId: tx.scheduleId,
        });
        expect(after.postings[0]).toEqual(tx.postings[0]);
        expect(after.postings[1]).toMatchObject({ accountId: food, amount: 1000 });
      }),
    );

    it.effect("recategorizes reconciled transactions, keeping them reconciled", () =>
      Effect.gen(function* recategorizesReconciledTransactionsKeepingThemReconciled() {
        const tx = yield* spend({ category: general, cleared: true });
        yield* call("reconcile_account", { id: checking, balance: -1000 });
        expect(
          present((yield* call("get_transaction", { id: tx.id })).postings[0]).reconciled,
        ).toBe(true);
        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
        });
        expect(rule.recategorized).toEqual([tx.id]);
        const after = yield* call("get_transaction", { id: tx.id });
        expect(after.postings[0]).toMatchObject({ reconciled: true, cleared: true, amount: -1000 });
        expect(present(after.postings[1]).accountId).toBe(food);
      }),
    );

    it.effect("leaves splits alone, as apply_rules does", () =>
      Effect.gen(function* leavesSplitsAloneAsApplyRules() {
        const split = yield* spend({
          splits: [
            { category: general, amount: -600 },
            { category: bills, amount: -400 },
          ],
        });

        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
        });
        expect(rule.recategorized).toEqual([]);
        const after = yield* call("get_transaction", { id: split.id });
        expect(after.postings.map((p) => p.accountId)).toEqual(
          split.postings.map((p) => p.accountId),
        );
      }),
    );

    it.effect("leaves transfers alone, and recategorizes off-budget accounts' transactions", () =>
      Effect.gen(function* leavesTransfersAloneAndRecategorizesOff() {
        const savings = (yield* call("create_account", { name: "Savings", onBudget: false })).id;
        const transfer = yield* spend({ transferAccount: savings });
        const offBudget = yield* spend({ account: savings, category: general });
        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
        });
        expect(rule.recategorized).toEqual([offBudget.id]);
        expect(yield* call("get_transaction", { id: transfer.id })).toEqual(transfer);
      }),
    );

    it.effect("leaves a transaction an applied receipt categorized", () =>
      Effect.gen(function* leavesATransactionAnAppliedReceipt() {
        const tx = yield* spend({ category: general });
        const plain = yield* spend({ category: general, date: "2026-10-11" });
        const { receipt } = yield* call("create_receipt", {
          date: "2026-10-10",
          payee: "Lidl",
          total: 1000,
          lines: [{ text: "Soap", lineTotal: 1000, budgetCategoryId: bills }],
          payments: [{ transactionId: tx.id }],
        });
        yield* call("apply_receipt_to_transaction", { id: receipt.id });
        expect(yield* categoryOf(tx.id)).toBe(bills);
        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
        });
        expect(rule.recategorized).toEqual([plain.id]);
        expect(yield* categoryOf(tx.id)).toBe(bills);
        expect((yield* call("get_receipt", { id: receipt.id })).status.applied).toBe(true);
      }),
    );

    it.effect("does nothing with recategorize false", () =>
      Effect.gen(function* doesNothingWithRecategorizeFalse() {
        const tx = yield* spend({ category: general });
        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
          recategorize: false,
        });
        expect(rule.recategorized).toEqual([]);
        expect(yield* categoryOf(tx.id)).toBe(general);
      }),
    );

    it.effect("does nothing for a rule whose category is computed, cleared or split", () =>
      Effect.gen(function* doesNothingForARuleWhose() {
        const tx = yield* spend({ category: general });
        const cases: RuleAction[][] = [
          [{ op: "set", field: "category", value: null }],
          [{ op: "set", field: "category", value: "", template: food }],
          [{ op: "set", field: "notes", value: "x" }],
          [
            setCategory(food),
            { op: "set", field: "category", value: bills, splitIndex: 1 },
            { op: "set-split-amount", splitIndex: 1, method: "remainder" },
          ],
        ];

        for (const actions of cases) {
          const rule = yield* call("create_rule", { conditions: payeeIs(lidl), actions });
          expect(rule.recategorized).toEqual([]);
          yield* call("delete_rules", { ids: [rule.id] });
        }
        expect(yield* categoryOf(tx.id)).toBe(general);
      }),
    );

    it.effect("applies the last set-category action, as running the rule would", () =>
      Effect.gen(function* appliesTheLastSetCategoryAction() {
        const tx = yield* spend();
        yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(bills), setCategory(food)],
        });
        expect(yield* categoryOf(tx.id)).toBe(food);
      }),
    );

    it.effect("applies only this rule's category, whatever later-stage rules set", () =>
      Effect.gen(function* appliesOnlyThisRuleSCategory() {
        const tx = yield* spend();
        yield* call("create_rule", {
          stage: "post",
          conditions: payeeIs(lidl),
          actions: [setCategory(bills)],
          recategorize: false,
        });
        yield* call("create_rule", { conditions: payeeIs(lidl), actions: [setCategory(food)] });
        expect(yield* categoryOf(tx.id)).toBe(food);
      }),
    );
  });

  describe("recategorizing on update_rule", () => {
    const lidlRule = Effect.fnUntraced(function* lidlRule(category: string = general) {
      return (yield* call("create_rule", {
        conditions: payeeIs(lidl),
        actions: [setCategory(category)],
      })).id;
    });

    it.effect("sets a changed category, over categories set by hand", () =>
      Effect.gen(function* setsAChangedCategoryOverCategories() {
        const a = yield* spend();
        const id = yield* lidlRule();
        const b = yield* spendByHand(bills);
        expect(yield* categoryOf(b.id)).toBe(bills);
        const updated = yield* call("update_rule", { id, actions: [setCategory(food)] });
        expect(new Set(updated.recategorized)).toEqual(new Set([a.id, b.id]));
        expect(yield* categoryOf(a.id)).toBe(food);
        expect(yield* categoryOf(b.id)).toBe(food);
      }),
    );

    it.effect("sets a category added to a rule that had none", () =>
      Effect.gen(function* setsACategoryAddedToA() {
        const tx = yield* spend({ category: general });
        const { id } = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [{ op: "set", field: "notes", value: "x" }],
        });
        expect(yield* categoryOf(tx.id)).toBe(general);
        const updated = yield* call("update_rule", {
          id,
          actions: [{ op: "set", field: "notes", value: "x" }, setCategory(food)],
        });
        expect(updated.recategorized).toEqual([tx.id]);
      }),
    );

    it.effect("does nothing when only the conditions change", () =>
      Effect.gen(function* doesNothingWhenOnlyTheConditions() {
        const id = yield* lidlRule();
        const tx = yield* spendByHand(bills, { payee: "Aldi" });
        const updated = yield* call("update_rule", { id, conditions: payeeIs(aldi) });
        expect(updated.recategorized).toEqual([]);
        expect(yield* categoryOf(tx.id)).toBe(bills);
      }),
    );

    it.effect("does nothing when other actions, the stage or the join change", () =>
      Effect.gen(function* doesNothingWhenOtherActionsThe() {
        const id = yield* lidlRule();
        const tx = yield* spendByHand(bills);
        const changes: Omit<BookInput<"update_rule">, "id">[] = [
          { actions: [{ op: "set", field: "notes", value: "x" }, setCategory(general)] },
          { stage: "post" },
          { conditionsOp: "or" },
          { actions: [setCategory(general)] },
        ];

        for (const change of changes) {
          const updated = yield* call("update_rule", { id, ...change });
          expect(updated.recategorized).toEqual([]);
        }
        expect(yield* categoryOf(tx.id)).toBe(bills);
        expect((yield* call("get_transaction", { id: tx.id })).notes).toBe(null);
      }),
    );

    it.effect("matches with the conditions as saved", () =>
      Effect.gen(function* matchesWithTheConditionsAsSaved() {
        const id = yield* lidlRule();
        const atLidl = yield* spendByHand(bills);
        const atAldi = yield* spendByHand(bills, { payee: "Aldi" });
        const updated = yield* call("update_rule", {
          id,
          conditions: payeeIs(aldi),
          actions: [setCategory(food)],
        });
        expect(updated.recategorized).toEqual([atAldi.id]);
        expect(yield* categoryOf(atLidl.id)).toBe(bills);
      }),
    );

    it.effect("does nothing with recategorize false", () =>
      Effect.gen(function* doesNothingWithRecategorizeFalse() {
        const id = yield* lidlRule();
        const tx = yield* spendByHand(bills);
        const updated = yield* call("update_rule", {
          id,
          actions: [setCategory(food)],
          recategorize: false,
        });
        expect(updated.recategorized).toEqual([]);
        expect(yield* categoryOf(tx.id)).toBe(bills);
      }),
    );

    it.effect("is one undo step with the rule change", () =>
      Effect.gen(function* isOneUndoStepWithThe() {
        const id = yield* lidlRule();
        const tx = yield* spendByHand(bills);
        yield* call("update_rule", { id, actions: [setCategory(food)] });
        expect(yield* categoryOf(tx.id)).toBe(food);
        expect((yield* call("undo")).done).toBe(true);
        expect(yield* categoryOf(tx.id)).toBe(bills);
        expect((yield* call("get_rule", { id })).actions).toEqual([setCategory(general)]);
        yield* call("redo");
        expect(yield* categoryOf(tx.id)).toBe(food);
        expect((yield* call("get_rule", { id })).actions).toEqual([setCategory(food)]);
      }),
    );

    it.effect("keeps apply_rules applying every action of the rule", () =>
      Effect.gen(function* keepsApplyRulesApplyingEveryAction() {
        const tx = yield* spend({ category: general });
        const { id } = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [
            { op: "set", field: "notes", value: "applied" },
            { op: "set", field: "payee_name", value: "Discounter" },
            setCategory(food),
          ],
          recategorize: false,
        });
        const applied = yield* call("apply_rules", { rule: id });
        expect(applied.updated.map((each) => each.id)).toEqual([tx.id]);
        expect(present(applied.updated[0]).notes).toBe("applied");
        expect(present(applied.updated[0]).payee).toBe("Discounter");
        expect(yield* categoryOf(tx.id)).toBe(food);
      }),
    );
  });

  describe("preview_rule with a category", () => {
    it.effect("counts what saving would recategorize, changing nothing", () =>
      Effect.gen(function* countsWhatSavingWouldRecategorizeChanging() {
        const savings = (yield* call("create_account", { name: "Savings", onBudget: false })).id;
        const plain = yield* spend({ category: general });
        yield* spend({ category: food });
        yield* spend({ transferAccount: savings });
        yield* spend({
          splits: [
            { category: general, amount: -600 },
            { category: bills, amount: -400 },
          ],
        });

        const preview = yield* call("preview_rule", {
          conditions: payeeIs(lidl),
          category: food,
          account: savings,
        });
        expect(preview.total).toBe(1);
        expect(preview.recategorizes).toBe(1);
        expect(yield* categoryOf(plain.id)).toBe(general);
        const without = yield* call("preview_rule", { conditions: payeeIs(lidl) });
        expect(without.total).toBe(5);
        expect(without.recategorizes).toBeUndefined();
        const rule = yield* call("create_rule", {
          conditions: payeeIs(lidl),
          actions: [setCategory(food)],
        });
        expect(rule.recategorized).toEqual([plain.id]);
      }),
    );
  });
});
