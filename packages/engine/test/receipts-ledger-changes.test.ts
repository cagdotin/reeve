import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const applied = Effect.fnUntraced(function* applied() {
  const book = (yield* s.call("create_book", { name: "Groceries" })).id;
  const account = (yield* s.call("create_account", { book, name: "Checking", balance: 10_000 })).id;
  const groups = yield* s.call("list_categories", { book });
  const [food, other] = present(
    groups.find((group: { isIncome: boolean }) => !group.isIncome),
  ).categories;
  const payee = (yield* s.call("create_payee", { book, name: "Grocer" })).id;
  const transaction = (yield* s.call("create_transaction", {
    book,
    account,
    date: "2026-01-02",
    amount: -1000,
    payee: "Grocer",
  })).id;

  const { receipt } = yield* s.call("create_receipt", {
    book,
    date: "2026-01-02",
    payeeId: payee,
    total: 1000,
    lines: [{ text: "Apples", lineTotal: 1000, budgetCategoryId: present(food).id }],
    payments: [{ transactionId: transaction }],
  });
  yield* s.call("apply_receipt_to_transaction", { book, id: receipt.id });
  const { file } = yield* s.call("get_book", { book });
  return {
    book,
    account,
    food: present(food).id,
    other: present(other).id,
    payee,
    transaction,
    receipt: receipt.id,
    file,
  };
});

const rows = (file: string, table: string) => {
  const db = new DatabaseSync(file);
  try {
    return db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  } finally {
    db.close();
  }
};

describe("an applied receipt when the ledger around it changes", () => {
  it.effect("keeps its split when a saved rule recategorizes what it matches", () =>
    Effect.gen(function* keepsItsSplit() {
      const kept = yield* applied();
      const before = yield* s.call("get_transaction", { book: kept.book, id: kept.transaction });
      const postings = rows(kept.file, "postings");
      const rule = yield* s.call("create_rule", {
        book: kept.book,
        conditions: [{ field: "payee", op: "is", value: kept.payee }],
        actions: [{ op: "set", field: "category", value: kept.other }],
      });
      expect(rule.recategorized).toEqual([]);
      expect(yield* s.call("get_transaction", { book: kept.book, id: kept.transaction })).toEqual(
        before,
      );
      expect(rows(kept.file, "postings")).toEqual(postings);
    }),
  );

  it.effect(
    "follows a payee merge, a deleted category and a transaction merge, with undo and redo",
    () =>
      Effect.gen(function* followsMerges() {
        const kept = yield* applied();
        const nextPayee = (yield* s.call("create_payee", { book: kept.book, name: "New grocer" }))
          .id;
        yield* s.call("merge_payees", { book: kept.book, target: nextPayee, merge: [kept.payee] });
        expect(present(rows(kept.file, "receipts")[0]).payee_id).toBe(nextPayee);
        yield* s.call("undo", { book: kept.book });
        expect(present(rows(kept.file, "receipts")[0]).payee_id).toBe(kept.payee);
        yield* s.call("redo", { book: kept.book });
        expect(present(rows(kept.file, "receipts")[0]).payee_id).toBe(nextPayee);
        yield* s.call("delete_category", {
          book: kept.book,
          id: kept.food,
          transferCategory: kept.other,
        });
        expect(present(rows(kept.file, "receipt_lines")[0]).budget_category_id).toBe(kept.other);
        const duplicate = yield* s.call("duplicate_transactions", {
          book: kept.book,
          ids: [kept.transaction],
        });
        const duplicateId = present(duplicate[0]).id;
        yield* s.call("merge_transactions", {
          book: kept.book,
          keep: duplicateId,
          drop: kept.transaction,
        });
        expect(present(rows(kept.file, "receipt_payments")[0]).transaction_id).toBe(duplicateId);
        yield* s.call("undo", { book: kept.book });
        expect(present(rows(kept.file, "receipt_payments")[0]).transaction_id).toBe(
          kept.transaction,
        );
      }),
  );

  it.effect(
    "is backed up and restored with its photo, also one left in the trash, and its split",
    () =>
      Effect.gen(function* backsUpAndRestores() {
        const kept = yield* applied();
        const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-receipts-backup-" });
        const image = s.path.join(folder, "photo.png");
        yield* s.files.writeFile(image, Buffer.from("89504e470d0a1a0a", "hex"));
        const photo = yield* s.call("attach_receipt_photo", {
          book: kept.book,
          receipt: kept.receipt,
          path: image,
        });
        yield* s.call("delete_receipt_photo", { book: kept.book, id: photo.id });
        expect(yield* s.files.exists(photo.path)).toBe(false);
        yield* s.call("undo", { book: kept.book });
        expect(Buffer.from(yield* s.files.readFile(photo.path))).toEqual(
          Buffer.from(yield* s.files.readFile(image)),
        );
        yield* s.call("redo", { book: kept.book });
        expect(rows(kept.file, "receipt_photos")).toEqual([]);
        yield* s.call("undo", { book: kept.book });
        yield* s.files.rename(
          photo.path,
          s.path.join(s.home, "receipts", kept.book, ".trash", kept.receipt, photo.fileName),
        );

        const backup = yield* s.call("export_book", {
          book: kept.book,
          path: s.path.join(folder, "book.sqlite"),
        });

        expect(
          backup.photos,
          "An older reeve left the file in the trash until the receipt was read.",
        ).not.toBeNull();

        const restored = yield* s.call("restore_book", {
          path: backup.path,
          name: "Restored",
        });
        const restoredBook = yield* s.call("get_book", { book: restored.id });
        for (const table of [
          "receipts",
          "receipt_lines",
          "receipt_payments",
          "receipt_photos",
          "postings",
        ]) {
          expect(rows(restoredBook.file, table)).toEqual(rows(kept.file, table));
        }
        expect(
          yield* s.call("get_transaction", { book: restored.id, id: kept.transaction }),
        ).toEqual(yield* s.call("get_transaction", { book: kept.book, id: kept.transaction }));
        expect(
          Buffer.from(
            yield* s.files.readFile(
              s.path.join(s.home, "receipts", restored.id, kept.receipt, photo.fileName),
            ),
          ),
        ).toEqual(Buffer.from(yield* s.files.readFile(image)));
      }),
  );
});
