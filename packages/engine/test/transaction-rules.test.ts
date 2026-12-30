import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, inBook, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let account: string;

let food: string;

let bills: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    account = (yield* s.call("create_account", { book, name: "Checking" })).id;
    const [usual] = yield* s.call("list_categories", { book });
    food = present(present(usual).categories.find((c) => c.name === "Food")).id;
    bills = present(present(usual).categories.find((c) => c.name === "Bills")).id;
  }),
);

const call = inBook(
  () => s,
  () => book,
);

const payee = Effect.fnUntraced(function* payee(name: string) {
  return (yield* call("create_payee", { name })).id;
});

const learns = Effect.fnUntraced(function* learns(id: string) {
  return present((yield* call("list_payees")).find((each) => each.id === id)).learnCategories;
});

type ImportRow = NonNullable<BookInput<"import_transactions">["rows"]>[number];

const importLine = Effect.fnUntraced(function* importLine(row: ImportRow) {
  const { added } = yield* call("import_transactions", { account, rows: [row] });
  const page = yield* call("list_transactions", { account });

  return page.rows.find((each) => each.transactionId === added[0]);
});

describe("transaction_rules", () => {
  it.effect("replays an imported line: the rename, then the category it led to", () =>
    Effect.gen(function* replaysAnImportedLineTheRename() {
      const lidl = yield* payee("Lidl");

      const rename = yield* call("create_rule", {
        stage: "pre",
        conditions: [{ field: "imported_payee", op: "contains", value: "lidl" }],
        actions: [{ op: "set", field: "payee", value: lidl }],
      });

      const categorize = yield* call("create_rule", {
        conditions: [{ field: "payee", op: "is", value: lidl }],
        actions: [{ op: "set", field: "category", value: food }],
      });

      const row = yield* importLine({
        date: "2026-03-02",
        amount: -1250,
        payee: "LIDL 1234 BERLIN",
        importedId: "line-1",
      });

      const result = yield* call("transaction_rules", { id: present(row).transactionId });

      expect(result.origin).toBe("imported");
      expect(
        result.applied.map((each) => ({ rule: each.rule.id, changes: each.changes })),
        "the rename runs first, then the category rule it made match",
      ).toEqual([
        {
          rule: rename.id,
          changes: [{ field: "payee", from: "Lidl 1234 Berlin", to: "Lidl", holds: true }],
        },
        {
          rule: categorize.id,
          changes: [{ field: "category", from: null, to: "Food", holds: true }],
        },
      ]);
      expect(result.matching.map((each) => each.id)).toEqual([rename.id, categorize.id]);
    }),
  );

  it.effect("says when the transaction no longer carries what a rule set", () =>
    Effect.gen(function* saysWhenTheTransactionNoLonger() {
      const lidl = yield* payee("Lidl");
      yield* call("create_rule", {
        conditions: [{ field: "payee", op: "is", value: lidl }],
        actions: [{ op: "set", field: "category", value: food }],
      });

      const tx = yield* call("create_transaction", {
        account,
        date: "2026-03-02",
        amount: -1250,
        payee: "Lidl",
      });

      yield* call("update_transaction", { id: tx.id, account, category: bills });

      const result = yield* call("transaction_rules", { id: tx.id });

      expect(result.origin).toBe("entered");
      expect(present(result.applied[0]).changes).toEqual([
        { field: "category", from: null, to: "Food", holds: false },
      ]);
      expect(result.matching, "the rule's payee condition still matches").toHaveLength(1);
    }),
  );

  it.effect("lists a rule that matches now but changed nothing on the replay", () =>
    Effect.gen(function* listsARuleThatMatchesNow() {
      const tx = yield* call("create_transaction", {
        account,
        date: "2026-03-02",
        amount: -1250,
        payee: "Corner Shop",
        category: food,
      });

      const byCategory = yield* call("create_rule", {
        conditions: [{ field: "category", op: "is", value: food }],
        actions: [{ op: "append-notes", value: " (groceries)" }],
        recategorize: false,
      });

      const result = yield* call("transaction_rules", { id: tx.id });

      expect(result.applied, "the replay starts without the category").toEqual([]);
      expect(result.matching.map((each) => each.id)).toEqual([byCategory.id]);
    }),
  );

  it.effect("refuses a transaction it cannot find or an account it is not on", () =>
    Effect.gen(function* refusesATransactionItCannotFind() {
      const tx = yield* call("create_transaction", { account, date: "2026-03-02", amount: -1 });
      const other = (yield* call("create_account", { name: "Savings" })).id;
      expect((yield* s.fails("transaction_rules", { book, id: "nope" }))._tag).toBe("NotFound");
      expect((yield* s.fails("transaction_rules", { book, id: tx.id, account: other }))._tag).toBe(
        "InvalidRequest",
      );
    }),
  );
});

describe("a category rule written by hand", () => {
  it.effect("turns learning off for the payees it names", () =>
    Effect.gen(function* turnsLearningOffForThePayees() {
      const lidl = yield* payee("Lidl");
      const aldi = yield* payee("Aldi");
      const rewe = yield* payee("Rewe");
      yield* call("create_rule", {
        conditions: [{ field: "payee", op: "oneOf", value: [lidl, aldi] }],
        actions: [{ op: "set", field: "category", value: food }],
      });
      expect([yield* learns(lidl), yield* learns(aldi), yield* learns(rewe)]).toEqual([
        false,
        false,
        true,
      ]);
    }),
  );

  it.effect("leaves learning on for a rule that sets no category", () =>
    Effect.gen(function* leavesLearningOnForARule() {
      const lidl = yield* payee("Lidl");
      yield* call("create_rule", {
        conditions: [{ field: "payee", op: "is", value: lidl }],
        actions: [{ op: "set", field: "notes", value: "groceries" }],
      });
      expect(yield* learns(lidl)).toBe(true);
    }),
  );

  it.effect("stays as written when the payee's picks change", () =>
    Effect.gen(function* staysAsWrittenWhenThePayee() {
      const lidl = yield* payee("Lidl");

      const rule = yield* call("create_rule", {
        conditions: [{ field: "payee", op: "is", value: lidl }],
        actions: [{ op: "set", field: "category", value: food }],
      });

      for (const date of ["2026-03-01", "2026-03-02", "2026-03-03"]) {
        yield* call("create_transaction", {
          account,
          date,
          amount: -1,
          payee: "Lidl",
          category: bills,
        });
      }

      expect(present((yield* call("get_rule", { id: rule.id })).actions[0])).toMatchObject({
        value: food,
      });
    }),
  );

  it.effect("takes over a learned rule once edited, and undo gives learning back", () =>
    Effect.gen(function* takesOverALearnedRuleOnce() {
      const lidl = yield* payee("Lidl");

      for (const date of ["2026-03-01", "2026-03-02", "2026-03-03"]) {
        yield* call("create_transaction", {
          account,
          date,
          amount: -1,
          payee: "Lidl",
          category: food,
        });
      }

      const [learned] = yield* call("list_rules", { payee: lidl });
      expect(yield* learns(lidl), "learning made the rule").toBe(true);

      yield* call("update_rule", {
        id: present(learned).id,
        actions: [{ op: "set", field: "category", value: bills }],
        recategorize: false,
      });
      expect(yield* learns(lidl)).toBe(false);

      yield* call("undo");
      expect(yield* learns(lidl)).toBe(true);
      expect(
        present((yield* call("get_rule", { id: present(learned).id })).actions[0]),
      ).toMatchObject({ value: food });
    }),
  );
});
