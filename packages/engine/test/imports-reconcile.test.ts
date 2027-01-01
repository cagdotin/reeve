import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { compareFuzzyMatchCandidates } from "../src/imports/reconcile.ts";
import { scratch, present } from "./helpers.ts";
import type { Overrides, BookInput, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let account: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    account = (yield* s.call("create_account", { book, name: "Checking" })).id;
  }),
);

const reconcile = (
  rows: NonNullable<BookInput<"import_transactions">["rows"]>,
  options: Omit<BookInput<"import_transactions">, "account" | "rows"> = {},
) => s.call("import_transactions", { book, account, rows, ...options });

const payees = Effect.fnUntraced(function* payees() {
  return (yield* s.call("list_payees", { book })).map((p) => p.name);
});

const transactions = Effect.fnUntraced(function* transactions() {
  const page = yield* s.call("list_transactions", { book, account });
  return yield* Effect.forEach(
    page.rows,
    Effect.fnUntraced(function* reconciledRow(row) {
      const tx = yield* s.call("get_transaction", { book, id: row.transactionId });
      return {
        ...tx,
        importedId: present(tx.postings.find((posting) => posting.accountId === account))
          .importedId,
        amount: row.amount,
        cleared: row.cleared,
        counterpart: row.counterpart,
      };
    }),
    { concurrency: "unbounded" },
  );
});

const enter = Effect.fnUntraced(function* enter(
  fields: Overrides<"create_transaction", "account">,
) {
  return (yield* s.call("create_transaction", { book, account, ...fields })).id;
});

describe("reconciling imports", () => {
  it.effect("creates payees, title-cased", () =>
    Effect.gen(function* createsPayeesTitleCased() {
      const result = yield* reconcile([
        { date: "2020-01-02", payee: "bakkerij", amount: 4133 },
        { date: "2020-01-03", payee: "kroger", amount: 5000 },
      ]);
      expect(result.added).toHaveLength(2);
      expect((yield* payees()).toSorted()).toEqual(["Bakkerij", "Kroger"]);
      const all = yield* transactions();
      expect(present(all.find((tx) => tx.amount === 4133)).payee).toBe("Bakkerij");
      expect(present(all.find((tx) => tx.amount === 5000)).payee).toBe("Kroger");
    }),
  );

  it.effect("title-cases the payee and the imported payee by default", () =>
    Effect.gen(function* titleCasesThePayeeAndThe() {
      yield* reconcile([{ date: "2020-01-02", payee: "Nintendo Store New York NY", amount: 4133 }]);
      expect(yield* payees()).toEqual(["Nintendo Store New York Ny"]);
      expect(present((yield* transactions())[0]).importedPayee).toBe("Nintendo Store New York Ny");
    }),
  );

  it.effect("keeps the payee name, trimmed, without title case", () =>
    Effect.gen(function* keepsThePayeeNameTrimmedWithout() {
      yield* reconcile(
        [{ date: "2020-01-02", payee: "  Nintendo Store New York NY  ", amount: 4133 }],
        {
          titleCasePayees: false,
        },
      );
      expect(yield* payees()).toEqual(["Nintendo Store New York NY"]);
      expect(present((yield* transactions())[0]).importedPayee).toBe("Nintendo Store New York NY");
    }),
  );

  it.effect("handles rows without a payee", () =>
    Effect.gen(function* handlesRowsWithoutAPayee() {
      yield* enter({ date: "2020-01-01", amount: 2948 });
      const result = yield* reconcile([
        { date: "2020-01-02", amount: 0 },
        { date: "2020-01-01", amount: 2948 },
      ]);
      expect(result.added).toHaveLength(1);
      expect(result.updated).toHaveLength(1);
      expect(yield* transactions()).toHaveLength(2);
      expect(yield* payees()).toEqual([]);
    }),
  );

  it.effect("does not create blank payees", () =>
    Effect.gen(function* doesNotCreateBlankPayees() {
      yield* reconcile([{ date: "2020-01-02", payee: "     ", amount: 4133 }]);
      const [tx] = yield* transactions();
      expect(present(tx).payee).toBe(null);
      expect(present(tx).amount).toBe(4133);
      expect(present(tx).date).toBe("2020-01-02");
      expect(yield* payees()).toEqual([]);
    }),
  );

  it.effect("prefers a candidate with the same payee over a closer one", () =>
    Effect.gen(function* prefersACandidateWithTheSame() {
      const one = yield* enter({ date: "2017-10-15", amount: -2947, payee: "Bakkerij" });
      yield* enter({ date: "2017-10-17", amount: -2947 });
      const result = yield* reconcile([
        { date: "2017-10-17", payee: "bakkerij", amount: -2947, importedId: "imported1" },
      ]);
      expect(result.updated).toEqual([one]);
      const all = yield* transactions();
      expect(all).toHaveLength(2);
      expect(present(all.find((tx) => tx.id === one)).importedId).toBe("imported1");
    }),
  );

  it.effect("adds every row without reconcile, keeping payee names", () =>
    Effect.gen(function* addsEveryRowWithoutReconcileKeeping() {
      const rows = [
        { date: "2017-10-17", payee: "BAKKerij", amount: -2947 },
        { date: "2017-10-18", payee: "bakkERIj2", amount: -2947 },
        { date: "2017-10-19", payee: "bakkerij3", amount: -2947 },
        { date: "2017-10-20", payee: "BakkeriJ3", amount: -2947 },
      ];
      const result = yield* reconcile(rows, { reconcile: false });
      expect(result.added).toHaveLength(4);
      expect((yield* payees()).toSorted()).toEqual(["BAKKerij", "bakkERIj2", "bakkerij3"]);
      expect((yield* transactions()).map((tx) => tx.payee)).toEqual([
        "bakkerij3",
        "bakkerij3",
        "bakkERIj2",
        "BAKKerij",
      ]);
    }),
  );

  it.effect("lets a skipped row take its match without importing it", () =>
    Effect.gen(function* letsASkippedRowTakeIts() {
      yield* reconcile([{ date: "2024-04-05", amount: -899, payee: "Netflix" }]);
      const result = yield* reconcile([
        { date: "2024-04-05", amount: -899, payee: "Netflix", notes: "Subscription", skip: true },
        { date: "2024-04-03", amount: -899, payee: "Corner Coffee" },
      ]);
      expect(result.added).toHaveLength(1);
      expect(result.updated).toHaveLength(0);
      expect((yield* transactions()).map((tx) => [tx.date, tx.payee, tx.notes])).toEqual([
        ["2024-04-05", "Netflix", null],
        ["2024-04-03", "Corner Coffee", null],
      ]);
    }),
  );

  it.effect("does not merge transactions with different imported ids", () =>
    Effect.gen(function* doesNotMergeTransactionsWithDifferent() {
      const row = {
        amount: -1239,
        importedPayee: "Acme Inc.",
        payee: "Acme Inc.",
        notes: "TEST TRANSACTION",
        cleared: true,
      };
      yield* reconcile([{ ...row, date: "2024-04-05", importedId: "b85cdd57" }]);
      yield* reconcile([{ ...row, date: "2024-04-06", importedId: "ca1589b2" }]);
      expect(yield* payees()).toHaveLength(1);
      const all = yield* transactions();
      expect(all.map((tx) => [tx.importedId, tx.amount])).toEqual([
        ["ca1589b2", -1239],
        ["b85cdd57", -1239],
      ]);
    }),
  );

  it.effect("matches by imported id first and updates the match", () =>
    Effect.gen(function* matchesByImportedIdFirstAnd() {
      yield* reconcile([
        { date: "2024-01-10", amount: -500, payee: "Shop", importedId: "fit1", cleared: false },
      ]);
      const result = yield* reconcile([
        {
          date: "2024-01-30",
          amount: -999,
          payee: "Other",
          importedId: "fit1",
          notes: "late",
          cleared: true,
        },
      ]);
      expect(result.added).toEqual([]);
      expect(result.updated).toHaveLength(1);
      const [tx] = yield* transactions();
      expect(tx).toMatchObject({ payee: "Shop", notes: "late", cleared: true, amount: -500 });
    }),
  );

  it.effect("leaves a duplicate with nothing new as it is", () =>
    Effect.gen(function* leavesADuplicateWithNothingNew() {
      const rows = [
        { date: "2024-01-10", amount: -500, payee: "Shop", importedId: "fit1" },
        { date: "2024-01-11", amount: -700, payee: "Cafe" },
      ];
      const first = yield* reconcile(rows);
      const again = yield* reconcile(rows);
      expect(again.added).toEqual([]);
      expect(again.updated).toEqual([]);
      expect(again.skipped.toSorted()).toEqual(first.added.toSorted());
      expect(again.rows.map((row) => row.status)).toEqual(["duplicate", "duplicate"]);
      expect(yield* transactions()).toHaveLength(2);
    }),
  );

  it.effect("matches within seven days only", () =>
    Effect.gen(function* matchesWithinSevenDaysOnly() {
      yield* enter({ date: "2024-01-01", amount: -500 });
      const result = yield* reconcile([
        { date: "2024-01-08", amount: -500 },
        { date: "2024-01-09", amount: -500 },
      ]);
      expect(result.rows.map((row) => row.status)).toEqual(["update", "new"]);
    }),
  );

  it.effect("fills an entered transaction's missing payee, notes and category, and clears it", () =>
    Effect.gen(function* fillsAnEnteredTransactionSMissing() {
      const groups = yield* s.call("list_categories", { book });
      const food = present(groups[0]).categories.find((c) => c.name === "Food");
      const id = yield* enter({ date: "2024-02-01", amount: -1234 });
      const result = yield* reconcile([
        {
          date: "2024-02-02",
          amount: -1234,
          payee: "grocer",
          notes: "weekly",
          category: present(food).id,
          importedId: "x1",
        },
      ]);
      expect(result.updated).toEqual([id]);
      const [tx] = yield* transactions();
      expect(tx).toMatchObject({
        id,
        payee: "Grocer",
        notes: "weekly",
        importedId: "x1",
        importedPayee: "Grocer",
        cleared: true,
        counterpart: { kind: "category", id: present(food).id },
      });
    }),
  );

  it.effect("keeps what the existing transaction has", () =>
    Effect.gen(function* keepsWhatTheExistingTransactionHas() {
      const groups = yield* s.call("list_categories", { book });
      const food = present(groups[0]).categories.find((c) => c.name === "Food");
      const bills = present(groups[0]).categories.find((c) => c.name === "Bills");
      yield* enter({
        date: "2024-02-01",
        amount: -1234,
        payee: "Mine",
        notes: "kept",
        category: present(bills).id,
      });
      yield* reconcile([
        {
          date: "2024-02-01",
          amount: -1234,
          payee: "Theirs",
          notes: "dropped",
          category: present(food).id,
        },
      ]);
      const [tx] = yield* transactions();
      expect(tx).toMatchObject({
        payee: "Mine",
        notes: "kept",
        counterpart: { id: present(bills).id },
      });
    }),
  );

  it.effect("does not update a reconciled transaction", () =>
    Effect.gen(function* doesNotUpdateAReconciledTransaction() {
      const id = yield* enter({ date: "2024-02-01", amount: -1234, cleared: true });
      yield* s.call("reconcile_account", { book, id: account, balance: -1234 });
      expect(present((yield* s.call("get_transaction", { book, id })).postings[0]).reconciled).toBe(
        true,
      );
      const result = yield* reconcile([{ date: "2024-02-01", amount: -1234, notes: "new" }]);
      expect(result.rows[0]).toMatchObject({ status: "duplicate", transactionId: id });
      expect((yield* s.call("get_transaction", { book, id })).notes).toBe(null);
    }),
  );

  it.effect("adds a matched row when forced to", () =>
    Effect.gen(function* addsAMatchedRowWhenForced() {
      yield* enter({ date: "2024-02-01", amount: -1234 });
      const result = yield* reconcile([{ date: "2024-02-01", amount: -1234, forceAdd: true }]);
      expect(result.added).toHaveLength(1);
      expect(yield* transactions()).toHaveLength(2);
    }),
  );

  it.effect("changes nothing in a dry run", () =>
    Effect.gen(function* changesNothingInADryRun() {
      const id = yield* enter({ date: "2024-02-01", amount: -1234 });
      const result = yield* reconcile(
        [
          { date: "2024-02-01", amount: -1234, notes: "x" },
          { date: "2024-02-05", amount: -1, payee: "New Payee" },
        ],
        { dryRun: true },
      );
      expect(result).toMatchObject({ dryRun: true, added: [], updated: [id] });
      expect(result.rows).toEqual([
        { index: 0, status: "update", transactionId: id },
        { index: 1, status: "new", transactionId: null },
      ]);
      expect(yield* transactions()).toHaveLength(1);
      expect(yield* payees()).toEqual([]);
    }),
  );

  it.effect("is one undo step", () =>
    Effect.gen(function* isOneUndoStep() {
      yield* reconcile([
        { date: "2024-02-01", amount: -1 },
        { date: "2024-02-02", amount: -2 },
      ]);
      yield* s.call("undo", { book });
      expect(yield* transactions()).toHaveLength(0);
    }),
  );

  it.effect("marks duplicates in a file preview and imports from the file", () =>
    Effect.gen(function* marksDuplicatesInAFilePreview() {
      const content = [
        "Date,Payee,Amount",
        "2024-03-01,Grocer,-42.50",
        "2024-03-02,Cafe,-3.00",
      ].join("\n");
      yield* enter({ date: "2024-03-01", amount: -4250, payee: "Grocer" });
      const preview = yield* s.call("preview_import", { book, account, content, fileType: "csv" });
      expect(preview.rows.map((row) => [row.payee, row.status, row.match !== null])).toEqual([
        ["Cafe", "new", false],
        ["Grocer", "update", true],
      ]);

      const result = yield* s.call("import_transactions", {
        book,
        account,
        content,
        fileType: "csv",
      });
      expect(result.added).toHaveLength(1);
      expect(result.updated).toHaveLength(1);
      expect(yield* transactions()).toHaveLength(2);
      const fromPreview = yield* s.call("import_transactions", {
        book,
        account,
        rows: preview.rows.map(
          ({
            index: _index,
            categoryName: _name,
            status: _status,
            match: _match,
            mayBeHere: _here,
            ...row
          }) => row,
        ),
      });
      expect(fromPreview.rows.map((row) => row.status)).toEqual(["duplicate", "duplicate"]);
    }),
  );

  it.effect("imports an OFX file once", () =>
    Effect.gen(function* importsAnOfxFileOnce() {
      const path = s.path.join(import.meta.dirname, "fixtures", "data.ofx");
      const first = yield* s.call("import_transactions", { book, account, path });
      expect(first.added).toHaveLength(10);
      const second = yield* s.call("import_transactions", { book, account, path });
      expect(second.added).toHaveLength(0);
      expect(second.skipped).toHaveLength(10);
    }),
  );

  it.effect("refuses an account that is not an asset or liability", () =>
    Effect.gen(function* refusesAnAccountThatIsNot() {
      const groups = yield* s.call("list_categories", { book });
      const error = yield* s.fails("import_transactions", {
        book,
        account: present(present(groups[0]).categories[0]).id,
        rows: [{ date: "2024-01-01", amount: 1 }],
      });
      expect(error._tag).toBe("InvalidRequest");
    }),
  );
});

describe("compareFuzzyMatchCandidates", () => {
  const date = "2024-04-05";
  const alreadyImported = { date: 20_240_405, importedId: "existing-import-id" };
  const notYetImported = { date: 20_240_405, importedId: null };
  it("breaks a tie on distance by preferring the unlinked candidate", () => {
    const compare = (a: typeof alreadyImported | typeof notYetImported, b: typeof a) =>
      compareFuzzyMatchCandidates(date, a, b);
    expect([alreadyImported, notYetImported].toSorted(compare)).toEqual([
      notYetImported,
      alreadyImported,
    ]);
    expect([notYetImported, alreadyImported].toSorted(compare)).toEqual([
      notYetImported,
      alreadyImported,
    ]);
  });

  it("prefers the closer date over imported id status", () => {
    const fartherButUnlinked = { date: 20_240_408, importedId: null };
    expect(
      [fartherButUnlinked, alreadyImported].toSorted((a, b) =>
        compareFuzzyMatchCandidates(date, a, b),
      ),
    ).toEqual([alreadyImported, fartherButUnlinked]);
  });
});
