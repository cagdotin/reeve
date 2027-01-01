import { beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { inBook, present, scratch } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

describe("categorize_transactions", () => {
  let s: Scratch;
  let book: string;
  let checking: string;
  let savings: string;
  let food: string;
  let bills: string;

  const call = inBook(
    () => s,
    () => book,
  );

  beforeEach(() =>
    Effect.gen(function* setUp() {
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* call("create_account", { name: "Checking" })).id;
      savings = (yield* call("create_account", { name: "Savings", onBudget: false })).id;
      const [group] = yield* call("list_categories");
      const named = (name: string) =>
        present(present(group).categories.find((each) => each.name === name)).id;
      food = named("Food");
      bills = named("Bills");
    }),
  );

  const spend = (input: Partial<BookInput<"create_transaction">> = {}) =>
    call("create_transaction", {
      account: checking,
      date: "2026-10-10",
      amount: -1000,
      ...input,
    }).pipe(Effect.map(({ id }) => id));

  const categorize = (...pairs: readonly (readonly [string, string | null])[]) =>
    call("categorize_transactions", {
      transactions: pairs.map(([id, category]) => ({ id, category })),
    });

  const refused = (...pairs: readonly (readonly [string, string | null])[]) =>
    s
      .fails("categorize_transactions", {
        book,
        transactions: pairs.map(([id, category]) => ({ id, category })),
      })
      .pipe(Effect.map(({ message }) => message));

  const categories = Effect.suspend(() =>
    call("list_transactions").pipe(
      Effect.map(
        ({ rows }) =>
          new Map(
            rows.map(({ counterpart, transactionId }) => [
              transactionId,
              counterpart.kind === "category" ? counterpart.id : null,
            ]),
          ),
      ),
    ),
  );

  it.effect("gives each its own category and says what changed, in one undo step", () =>
    Effect.gen(function* givesEachItsOwn() {
      const a = yield* spend();
      const b = yield* spend({ payee: "Power", amount: -500, category: food });
      const c = yield* spend({ category: food });
      const d = yield* spend({ category: bills });
      const before = yield* categories;
      const result = yield* categorize([a, food], [b, bills], [c, food], [d, null]);
      expect(result).toEqual({
        changed: [
          {
            id: a,
            account: checking,
            date: "2026-10-10",
            payee: null,
            amount: -1000,
            from: null,
            to: food,
          },
          {
            id: b,
            account: checking,
            date: "2026-10-10",
            payee: "Power",
            amount: -500,
            from: food,
            to: bills,
          },
          {
            id: d,
            account: checking,
            date: "2026-10-10",
            payee: null,
            amount: -1000,
            from: bills,
            to: null,
          },
        ],
        unchanged: [c],
      });
      expect(yield* categories).toEqual(
        new Map([
          [a, food],
          [b, bills],
          [c, food],
          [d, null],
        ]),
      );
      yield* call("undo");
      expect(yield* categories).toEqual(before);
    }),
  );

  it.effect("never learns a rule, where the same edits by hand do", () =>
    Effect.gen(function* neverLearns() {
      const ids = yield* Effect.forEach([1, 2, 3, 4, 5], () => spend({ payee: "Shop" }));
      yield* call("categorize_transactions", {
        transactions: ids.map((id) => ({ id, category: food })),
      });
      expect(yield* call("list_rules")).toEqual([]);
      yield* call("update_transactions", { ids, account: checking, category: bills });
      expect(yield* call("list_rules")).toHaveLength(1);
      yield* call("categorize_transactions", {
        transactions: ids.map((id) => ({ id, category: food })),
      });
      const [rule] = yield* call("list_rules");
      expect(present(rule).actions, "a learned rule stays as it was").toMatchObject([
        { value: bills },
      ]);
    }),
  );

  it.effect("changes nothing at all when one is refused", () =>
    Effect.gen(function* allOrNothing() {
      const plain = yield* spend();
      const split = yield* spend({
        splits: [
          { amount: -400, category: food },
          { amount: -600, category: bills },
        ],
      });
      const transfer = yield* spend({ transferAccount: savings, category: food });
      const { id: journal } = yield* call("create_journal_entry", {
        date: "2026-10-10",
        postings: [
          { account: food, amount: 100 },
          { account: bills, amount: -100 },
        ],
      });
      const before = yield* Effect.forEach([plain, split, transfer, journal], (id) =>
        call("get_transaction", { id }),
      );
      expect(yield* refused([plain, food], [split, food])).toContain(`${split} is a split`);
      expect(yield* refused([plain, food], [transfer, bills])).toContain(
        `${transfer} is a transfer`,
      );
      expect(yield* refused([plain, food], [transfer, null])).toContain("is a transfer");
      expect(yield* refused([plain, food], [journal, food])).toContain("on no asset or liability");
      expect(yield* refused([plain, food], ["gone", food])).toContain("gone");
      expect(yield* refused([plain, food], [plain, bills])).toBe("Name each transaction once");
      expect(yield* refused([plain, "gone"])).toContain("gone");
      expect(yield* refused([plain, savings])).toBe("Savings is not a category");
      expect(
        yield* Effect.forEach([plain, split, transfer, journal], (id) =>
          call("get_transaction", { id }),
        ),
      ).toEqual(before);
    }),
  );

  it.effect("keeps a reconciled posting as it is, as every edit of a category does", () =>
    Effect.gen(function* keepsReconciled() {
      const id = yield* spend({ cleared: true });
      yield* call("reconcile_account", { id: checking, balance: -1000 });
      const [own] = (yield* call("get_transaction", { id })).postings;
      expect(own).toMatchObject({ reconciled: true });
      yield* categorize([id, food]);
      const { postings } = yield* call("get_transaction", { id });
      expect(postings[0]).toEqual(own);
      expect(postings[1]).toMatchObject({ accountId: food, amount: 1000 });
    }),
  );

  it.effect("takes no undo step when every one has its category already", () =>
    Effect.gen(function* takesNoStep() {
      const id = yield* spend({ category: food });
      expect(yield* categorize([id, food])).toEqual({ changed: [], unchanged: [id] });
      expect(yield* categorize()).toEqual({ changed: [], unchanged: [] });
      yield* call("undo");
      expect((yield* call("list_transactions")).rows, "undo took the entry itself").toEqual([]);
    }),
  );
});
