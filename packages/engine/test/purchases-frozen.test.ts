import { Effect } from "effect";
import { receipts } from "@reeve/contract/catalog";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

vi.mock("@reeve/contract/features", () => ({ FEATURES: features }));

const features = vi.hoisted(() => ({ purchases: false }));

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

afterEach(() => {
  features.purchases = false;
});

const legacy = Effect.fnUntraced(function* legacy() {
  features.purchases = true;

  try {
    const book = (yield* s.call("create_book", { name: "Before the freeze" })).id;

    const account = (yield* s.call("create_account", { book, name: "Checking", balance: 10_000 }))
      .id;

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
    yield* s.call("update_book", { book, autoApplyReceipts: true });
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
  } finally {
    features.purchases = false;
  }
});

const rows = (file: string, table: string) => {
  const db = new DatabaseSync(file);

  try {
    return db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  } finally {
    db.close();
  }
};

describe("existing purchase data while the feature is frozen", () => {
  it.effect("rejects every frozen operation before creating a default book", () =>
    Effect.gen(function* rejectsEveryFrozenOperationBeforeCreating() {
      for (const name of Object.keys(receipts)) {
        expect({ name, tag: (yield* s.fails(name))._tag }).toEqual({ name, tag: "InvalidRequest" });
      }

      expect(yield* s.files.exists(s.path.join(s.home, "books"))).toBe(false);
    }),
  );

  it.effect(
    "keeps applied money and stored settings, and still protects it from automatic recategorization",
    () =>
      Effect.gen(function* keepsAppliedMoneyAndStoredSettings() {
        const old = yield* legacy();
        const before = yield* s.call("get_transaction", { book: old.book, id: old.transaction });
        const postings = rows(old.file, "postings");
        expect((yield* s.call("get_book", { book: old.book })).settings.autoApplyReceipts).toBe(
          true,
        );

        const rule = yield* s.call("create_rule", {
          book: old.book,
          conditions: [{ field: "payee", op: "is", value: old.payee }],
          actions: [{ op: "set", field: "category", value: old.other }],
        });

        expect(rule.recategorized).toEqual([]);
        expect(yield* s.call("get_transaction", { book: old.book, id: old.transaction })).toEqual(
          before,
        );
        expect(rows(old.file, "postings")).toEqual(postings);
        expect(
          (yield* s.fails("update_book", { book: old.book, autoApplyReceipts: false }))._tag,
        ).toBe("InvalidRequest");
      }),
  );

  it.effect("maintains legacy merge and category references with undo and redo", () =>
    Effect.gen(function* maintainsLegacyMergeAndCategoryReferences() {
      const old = yield* legacy();
      const nextPayee = (yield* s.call("create_payee", { book: old.book, name: "New grocer" })).id;
      yield* s.call("merge_payees", { book: old.book, target: nextPayee, merge: [old.payee] });
      expect(present(rows(old.file, "receipts")[0]).payee_id).toBe(nextPayee);
      yield* s.call("undo", { book: old.book });
      expect(present(rows(old.file, "receipts")[0]).payee_id).toBe(old.payee);
      yield* s.call("redo", { book: old.book });
      expect(present(rows(old.file, "receipts")[0]).payee_id).toBe(nextPayee);
      yield* s.call("delete_category", {
        book: old.book,
        id: old.food,
        transferCategory: old.other,
      });
      expect(present(rows(old.file, "receipt_lines")[0]).budget_category_id).toBe(old.other);

      const duplicate = yield* s.call("duplicate_transactions", {
        book: old.book,
        ids: [old.transaction],
      });

      const duplicateId = present(duplicate[0]).id;
      yield* s.call("merge_transactions", {
        book: old.book,
        keep: duplicateId,
        drop: old.transaction,
      });
      expect(present(rows(old.file, "receipt_payments")[0]).transaction_id).toBe(duplicateId);
      yield* s.call("undo", { book: old.book });
      expect(present(rows(old.file, "receipt_payments")[0]).transaction_id).toBe(old.transaction);
    }),
  );

  it.effect(
    "backs up and restores legacy rows, photos and ordinary ledger splits while disabled",
    () =>
      Effect.gen(function* backsUpAndRestoresLegacyRows() {
        const old = yield* legacy();
        const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-frozen-backup-" });
        const image = s.path.join(folder, "photo.png");
        yield* s.files.writeFile(image, Buffer.from("89504e470d0a1a0a", "hex"));
        features.purchases = true;

        const photo = yield* s.call("attach_receipt_photo", {
          book: old.book,
          receipt: old.receipt,
          path: image,
        });

        yield* s.call("delete_receipt_photo", { book: old.book, id: photo.id });
        features.purchases = false;
        expect(yield* s.files.exists(photo.path)).toBe(false);
        yield* s.call("undo", { book: old.book });
        expect(Buffer.from(yield* s.files.readFile(photo.path))).toEqual(
          Buffer.from(yield* s.files.readFile(image)),
        );
        yield* s.call("redo", { book: old.book });
        expect(rows(old.file, "receipt_photos")).toEqual([]);
        yield* s.call("undo", { book: old.book });
        yield* s.files.rename(
          photo.path,
          s.path.join(s.home, "receipts", old.book, ".trash", old.receipt, photo.fileName),
        );

        const backup = yield* s.call("export_book", {
          book: old.book,
          path: s.path.join(folder, "book.sqlite"),
        });

        expect(
          backup.photos,
          "Older versions restored files lazily on receipt reads; those reads are now disabled.",
        ).not.toBeNull();

        const restored = yield* s.call("restore_book", {
          path: backup.path,
          name: "Restored while frozen",
        });

        const restoredBook = yield* s.call("get_book", { book: restored.id });

        for (const table of [
          "receipts",
          "receipt_lines",
          "receipt_payments",
          "receipt_photos",
          "postings",
        ]) {
          expect(rows(restoredBook.file, table)).toEqual(rows(old.file, table));
        }

        expect(
          yield* s.call("get_transaction", { book: restored.id, id: old.transaction }),
        ).toEqual(yield* s.call("get_transaction", { book: old.book, id: old.transaction }));
        expect(
          Buffer.from(
            yield* s.files.readFile(
              s.path.join(s.home, "receipts", restored.id, old.receipt, photo.fileName),
            ),
          ),
        ).toEqual(Buffer.from(yield* s.files.readFile(image)));
      }),
  );
});
