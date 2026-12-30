import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { BookInput, Scratch } from "../helpers.ts";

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

const entry = (amount: number, extra: Partial<BookInput<"create_transaction">> = {}) =>
  s.call("create_transaction", { date: today(), account: checking, amount, ...extra });

const reconcile = Effect.fnUntraced(function* reconcile(account: string) {
  const { cleared } = present((yield* s.call("list_accounts")).find((each) => each.id === account));
  yield* s.call("reconcile_account", { id: account, balance: cleared });
});

const reconciledTotal = Effect.fnUntraced(function* reconciledTotal(account: string) {
  const { rows } = yield* s.call("list_transactions", { account, status: ["reconciled"] });

  return rows.reduce((sum, row) => sum + row.amount, 0);
});

it.effect("refuses when both copies are reconciled, since one would leave the agreed balance", () =>
  Effect.gen(function* refusesWhenBothCopiesAreReconciled() {
    const [a, b] = [yield* entry(-100, { cleared: true }), yield* entry(-100, { cleared: true })];
    yield* reconcile(checking);
    const failure = yield* s.fails("merge_transactions", { keep: a.id, drop: b.id });
    expect(failure.message).toContain("reconciled");
    expect(yield* reconciledTotal(checking)).toBe(-200);
    yield* s.call("delete_transactions", { ids: [b.id], confirmReconciled: true });
    expect(yield* reconciledTotal(checking)).toBe(-100);
  }),
);

it.effect(
  "refuses when the dropped copy's other side is reconciled and the kept one has its own category",
  () =>
    Effect.gen(function* refusesWhenTheDroppedCopyS() {
      const a = yield* entry(-100, { category: food });
      const b = yield* entry(-100, { transferAccount: savings });
      yield* s.call("update_transaction", { id: b.id, account: savings, cleared: true });
      yield* reconcile(savings);
      yield* s.fails("merge_transactions", { keep: a.id, drop: b.id });
      expect(yield* reconciledTotal(savings)).toBe(100);
    }),
);

it.effect("carries the other side over when the kept copy is uncategorized", () =>
  Effect.gen(function* carriesTheOtherSideOverWhen() {
    const a = yield* entry(-100);
    const b = yield* entry(-100, { transferAccount: savings });
    yield* s.call("update_transaction", { id: b.id, account: savings, cleared: true });
    yield* reconcile(savings);
    yield* s.call("merge_transactions", { keep: a.id, drop: b.id });
    expect(yield* reconciledTotal(savings)).toBe(100);
  }),
);

it.effect(
  "marks only the posting of the shared amount, in a kept copy with two on the account",
  () =>
    Effect.gen(function* marksOnlyThePostingOfThe() {
      const keep = yield* s.call("create_journal_entry", {
        date: today(),
        postings: [
          { account: checking, amount: -40 },
          { account: checking, amount: -100 },
          { account: food, amount: 140 },
        ],
      });

      const drop = yield* entry(-100, { category: food, cleared: true });
      yield* reconcile(checking);
      const merged = yield* s.call("merge_transactions", { keep: keep.id, drop: drop.id });

      const marks = merged.postings
        .filter((posting) => posting.accountId === checking)
        .map((posting) => [posting.amount, posting.reconciled]);

      expect(marks).toEqual([
        [-40, false],
        [-100, true],
      ]);
    }),
);
