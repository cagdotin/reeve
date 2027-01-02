import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { migrations } from "../src/db/migrations.gen.ts";
import { inBook, present, scratch, sha256 } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";
import { writeOlderBook } from "./older-book.ts";

const BEFORE_THE_RETURN = migrations.findIndex(({ sql }) => sql.includes("applied_category_id"));

const BEFORE_LINKED_BY = migrations.findIndex(({ sql }) => sql.includes("linked_by"));

const JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex");

const seedWith = (sha: string) => `
  INSERT OR IGNORE INTO undo_state (id, group_id, stack, active) VALUES (1, 1, 'undo', 0);
  INSERT INTO settings (key, value) VALUES
    ('name', '"Older"'), ('homeInitializedVersion', '1'), ('autoApplyReceipts', 'true');
  INSERT INTO category_groups (id, name, is_income, sort_order) VALUES ('usual', 'Usual', 0, 0);
  INSERT INTO accounts (id, name, type, on_budget, group_id, system, created_at) VALUES
    ('cash', 'Checking', 'asset', 1, NULL, NULL, 0),
    ('opening', 'Opening Balances', 'equity', 0, NULL, 'opening', 0),
    ('uncategorized', 'Uncategorized', 'expense', 0, NULL, 'uncategorized', 0),
    ('food', 'Food', 'expense', 0, 'usual', NULL, 0),
    ('home', 'Household', 'expense', 0, 'usual', NULL, 0);
  INSERT INTO payees (id, name) VALUES ('hofer', 'Hofer'), ('billa', 'Billa');
  INSERT INTO transactions (id, date, payee_id, created_at) VALUES
    ('shop', 20260105, 'hofer', 0), ('split', 20260102, 'billa', 0);
  INSERT INTO postings (id, transaction_id, account_id, amount, memo, cleared, sort_order) VALUES
    ('p1', 'shop', 'cash', -449, NULL, 1, 0), ('p2', 'shop', 'food', 449, NULL, 0, 1),
    ('p3', 'split', 'cash', -1000, NULL, 1, 0), ('p4', 'split', 'food', 700, 'Apples', 0, 1),
    ('p5', 'split', 'home', 300, 'Soap', 0, 2);
  INSERT INTO item_categories (id, name, parent_id, budget_category_id, created_at) VALUES
    ('groceries', 'Groceries', NULL, 'food', 0), ('dairy', 'Dairy', 'groceries', NULL, 0);
  INSERT INTO products (id, name, item_category_id, unit, size, size_unit, created_at) VALUES
    ('milk', 'Milk', 'dairy', 'l', 1, 'l', 0), ('bread', 'Bread', 'groceries', 'piece', NULL, NULL, 0);
  INSERT INTO product_aliases (id, product_id, payee_id, text, key, pack_size, rejected, created_at) VALUES
    ('a1', 'milk', 'hofer', 'MILCH 1L', 'milch 1l', 1, 0, 0);
  INSERT INTO receipts (id, payee_id, date, total, external_id, created_at) VALUES
    ('paper', 'hofer', 20260105, 449, 'img-9789', 0), ('second', 'billa', 20260102, 1000, NULL, 0);
  INSERT INTO receipt_lines (id, receipt_id, position, text, line_total, product_id, budget_category_id) VALUES
    ('l1', 'paper', 0, 'MILCH 1L', 149, 'milk', NULL), ('l2', 'paper', 1, 'BROT', 300, 'bread', NULL),
    ('l3', 'second', 0, 'Apples', 700, NULL, 'food'), ('l4', 'second', 1, 'Soap', 300, NULL, 'home');
  INSERT INTO receipt_photos (id, receipt_id, position, file_name, mime_type, size, sha256, created_at) VALUES
    ('photo', 'paper', 1, '1-img-9789.jpg', 'image/jpeg', ${JPEG.length}, '${sha}', 0);
`;

let s: Scratch;

let file: string;

const call = inBook(
  () => s,
  () => "older",
);

const rows = (sql: string) => {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
};

const ledger = () => [
  rows("SELECT id, date, payee_id, notes FROM transactions ORDER BY id"),
  rows("SELECT id, transaction_id, account_id, amount, memo, cleared FROM postings ORDER BY id"),
];

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    file = s.path.join(s.home, "books", "older.sqlite");
    yield* s.files.makeDirectory(s.path.dirname(file), { recursive: true });
    writeOlderBook(file, BEFORE_THE_RETURN, seedWith(yield* sha256(JPEG)));
    const photos = s.path.join(s.home, "receipts", "older", "paper");
    yield* s.files.makeDirectory(photos, { recursive: true });
    yield* s.files.writeFile(s.path.join(photos, "1-img-9789.jpg"), JPEG);
  }),
);

describe("a book with receipts from before Purchases returned, none of them paid", () => {
  it.effect("opens and reads with every transaction and receipt as it was", () =>
    Effect.gen(function* opensAsItWas() {
      const before = ledger();
      const paper = yield* call("get_receipt", { id: "paper" });
      expect(paper).toMatchObject({
        payee: "Hofer",
        printedStore: "Hofer",
        externalId: "img-9789",
        duplicates: [],
        status: { balanced: true, categorized: true, matched: false, applied: false },
        payments: [],
        lines: [
          { text: "MILCH 1L", productId: "milk", lineTotal: 149 },
          { text: "BROT", productId: "bread", lineTotal: 300 },
        ],
      });
      const [photo] = paper.photos;
      expect(photo).toMatchObject({ fileName: "1-img-9789.jpg", exists: true });
      expect(Buffer.from(yield* s.files.readFile(present(photo).path))).toEqual(JPEG);
      expect((yield* call("list_receipts")).total).toBe(2);
      expect(yield* call("get_product", { id: "milk" })).toMatchObject({
        name: "Milk",
        itemCategoryId: "dairy",
        aliases: [{ text: "MILCH 1L", payeeId: "hofer", rejected: false }],
      });
      yield* call("list_accounts");
      expect(migrations.length).toBeGreaterThan(BEFORE_THE_RETURN);
      expect(rows("SELECT count(*) AS applied FROM __migrations")).toEqual([
        { applied: migrations.length },
      ]);
      expect(ledger(), "autoApplyReceipts was left on, and still nothing moves").toEqual(before);
      expect(rows("SELECT * FROM receipt_payments")).toEqual([]);
    }),
  );

  it.effect("links and applies a receipt when asked, and one undo each takes it back", () =>
    Effect.gen(function* linksWhenAsked() {
      yield* call("update_book", { autoApplyReceipts: false });
      const before = ledger();
      expect((yield* call("auto_match_receipts")).linked).toMatchObject([
        { receiptId: "paper", transactionId: "shop" },
        { receiptId: "second", transactionId: "split" },
      ]);
      expect(ledger()).toEqual(before);
      expect((yield* call("get_receipt", { id: "second" })).status.applied).toBe(true);
      yield* call("update_receipt", {
        id: "paper",
        lines: [{ id: "l2", budgetCategoryId: "home" }],
      });
      yield* call("apply_receipt_to_transaction", { id: "paper" });
      const { postings } = yield* call("get_transaction", { id: "shop" });
      expect(postings.map(({ accountId, amount }) => [accountId, amount])).toEqual([
        ["cash", -449],
        ["food", 149],
        ["home", 300],
      ]);
      yield* call("undo");
      expect(ledger()).toEqual(before);
    }),
  );

  it.effect("recognizes what it already knew on a new receipt", () =>
    Effect.gen(function* recognizes() {
      const { receipt, created } = yield* call("create_receipt", {
        date: "2026-02-01",
        payee: "Hofer",
        total: 149,
        lines: [{ text: "MILCH 1L", lineTotal: 149 }],
      });
      expect(created).toBe(true);
      expect(receipt).toMatchObject({ payeeId: "hofer", lines: [{ productId: "milk" }] });
      const again = yield* call("create_receipt", {
        date: "2026-01-05",
        total: 449,
        externalId: "img-9789",
      });
      expect(again).toMatchObject({ created: false, receipt: { id: "paper" } });
    }),
  );

  it.effect(
    "takes changes to its products, item categories and photo, each undone by one undo",
    () =>
      Effect.gen(function* takesChanges() {
        yield* call("get_receipt", { id: "paper" });
        const before = rows("SELECT id, name, item_category_id FROM products ORDER BY id");
        yield* call("update_product", {
          id: "milk",
          name: "Whole milk",
          itemCategoryId: "groceries",
        });
        expect((yield* call("get_product", { id: "milk" })).name).toBe("Whole milk");
        yield* call("undo");
        expect(rows("SELECT id, name, item_category_id FROM products ORDER BY id")).toEqual(before);

        yield* call("delete_receipt_photo", { id: "photo" });
        expect((yield* call("get_receipt", { id: "paper" })).photos).toEqual([]);
        yield* call("undo");
        expect((yield* call("get_receipt", { id: "paper" })).photos).toMatchObject([
          { fileName: "1-img-9789.jpg", exists: true },
        ]);

        yield* call("delete_receipt", { id: "paper" });
        expect((yield* call("list_receipts")).total).toBe(1);
        yield* call("undo");
        expect((yield* call("get_receipt", { id: "paper" })).lines).toHaveLength(2);
      }),
  );
});

describe("a book with payments linked before reeve kept who linked them", () => {
  const PAID = `
    INSERT INTO receipts (id, payee_id, date, total, created_at) VALUES ('copy', 'hofer', 20260105, 449, 1);
    INSERT INTO transactions (id, date, payee_id, created_at) VALUES ('again', 20260106, 'hofer', 1);
    INSERT INTO postings (id, transaction_id, account_id, amount, cleared, sort_order) VALUES
      ('p6', 'again', 'cash', -449, 1, 0), ('p7', 'again', 'food', 449, 0, 1);
    INSERT INTO receipt_payments (id, receipt_id, transaction_id, amount, created_at) VALUES
      ('y1', 'paper', 'shop', 449, 0), ('y2', 'copy', 'again', 449, 1);
  `;

  beforeEach(() =>
    Effect.gen(function* setUpPaid() {
      file = s.path.join(s.home, "books", "paid.sqlite");
      writeOlderBook(file, BEFORE_LINKED_BY, seedWith(yield* sha256(JPEG)) + PAID);
    }),
  );

  const paidCall = inBook(
    () => s,
    () => "paid",
  );

  it.effect("reads them as unknown, and two paid receipts as two purchases", () =>
    Effect.gen(function* readsAsUnknown() {
      for (const id of ["paper", "copy"]) {
        expect(yield* paidCall("get_receipt", { id })).toMatchObject({
          payments: [{ amount: 449, linkedBy: null }],
          duplicates: [],
        });
      }
    }),
  );

  it.effect("keeps a person's confirmation, and undo makes it unknown again", () =>
    Effect.gen(function* keepsAConfirmation() {
      const linker = paidCall("get_receipt", { id: "paper" }).pipe(
        Effect.map(({ payments }) => present(payments[0]).linkedBy),
      );
      yield* paidCall("link_receipt_payment", { receipt: "paper", transaction: "shop" });
      expect(yield* linker).toBe("person");
      yield* paidCall("undo");
      expect(yield* linker).toBeNull();
      yield* paidCall("redo");
      expect(yield* linker).toBe("person");
    }),
  );
});
