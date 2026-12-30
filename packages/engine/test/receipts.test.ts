import { Effect } from "effect";
import { vi } from "vitest";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { Overrides, Scratch } from "./helpers.ts";

vi.mock("@reeve/contract/features", () => ({ FEATURES: { purchases: true } }));

let s: Scratch;

let book: string;

let checking: string;

let food: string;

let general: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    const groups = yield* s.call("list_categories", { book });
    food = present(present(groups[0]).categories.find((c) => c.name === "Food")).id;
    general = present(present(groups[0]).categories.find((c) => c.name === "General")).id;
  }),
);

const create = (input: Overrides<"create_receipt", "date" | "payee">) =>
  s.call("create_receipt", { book, date: "2026-10-10", payee: "Grocer", ...input });

describe("creating receipts", () => {
  it.effect("computes line totals, status and keeps raw text", () =>
    Effect.gen(function* computesLineTotalsStatusAndKeeps() {
      const { receipt, created } = yield* create({
        total: 1051,
        lines: [
          { text: "  MILK  1L ", quantity: 2, unitPrice: 129 },
          { text: "BREAD", lineTotal: 349 },
          { text: "APPLES", quantity: 0.5, unit: "kg", unitPrice: 201 },
          { text: "RETURN BOTTLE", lineTotal: -25 },
        ],
        adjustments: [
          { kind: "tax", amount: 300 },
          { kind: "discount", amount: -1 },
        ],
      });

      expect(created).toBe(true);
      expect(receipt.payee).toBe("Grocer");
      expect(receipt.lines.map((line) => line.lineTotal)).toEqual([258, 349, 101, -25]);
      expect(present(receipt.lines[0]).text).toBe("  MILK  1L ");
      expect(receipt.status).toMatchObject({
        itemsTotal: 683,
        adjustmentsTotal: 299,
        expectedTotal: 982,
        difference: 69,
        balanced: false,
        matched: false,
        categorized: false,
        applied: false,
        lineCount: 4,
        unassignedLines: 4,
      });
      expect(receipt.warnings.map((warning) => warning.code)).toEqual(["unbalanced"]);
    }),
  );

  it.effect("returns the same receipt for the same externalId", () =>
    Effect.gen(function* returnsTheSameReceiptForThe() {
      const first = yield* create({
        total: 100,
        externalId: "agent-1",
        lines: [{ text: "A", lineTotal: 100 }],
      });

      const again = yield* create({ total: 999, externalId: "agent-1", lines: [] });
      expect(again.created).toBe(false);
      expect(again.receipt.id).toBe(first.receipt.id);
      expect(again.receipt.total).toBe(100);
      const { total } = yield* s.call("list_receipts", { book });
      expect(total).toBe(1);
    }),
  );

  it.effect("warns, without failing, when a given line total differs by more than a cent", () =>
    Effect.gen(function* warnsWithoutFailingWhenAGiven() {
      const { receipt } = yield* create({
        total: 302,
        lines: [
          { text: "A", quantity: 1, unitPrice: 100, lineTotal: 101 },
          { text: "B", quantity: 1, unitPrice: 100, lineTotal: 201 },
        ],
      });

      expect(receipt.warnings).toEqual([
        expect.objectContaining({
          code: "line_total_mismatch",
          lineId: present(receipt.lines[1]).id,
        }),
      ]);
    }),
  );

  it.effect("refuses a line with neither total nor price, and rolls the whole receipt back", () =>
    Effect.gen(function* refusesALineWithNeitherTotal() {
      const error = yield* s.fails("create_receipt", {
        book,
        date: "2026-10-10",
        total: 100,
        lines: [{ text: "A", lineTotal: 100 }, { text: "B" }],
      });

      expect(error._tag).toBe("InvalidRequest");
      expect((yield* s.call("list_receipts", { book })).total).toBe(0);
    }),
  );

  it.effect("imports receipts from JSON, idempotent by externalId", () =>
    Effect.gen(function* importsReceiptsFromJsonIdempotentBy() {
      const content = JSON.stringify([
        {
          date: "2026-10-01",
          payee: "Grocer",
          total: 100,
          externalId: "x1",
          lines: [{ text: "A", lineTotal: 100 }],
        },
        {
          date: "2026-10-02",
          payee: "Baker",
          total: 250,
          lines: [{ text: "B", quantity: 2, unitPrice: 125 }],
        },
      ]);

      const results = yield* s.call("import_receipts", { book, content });
      expect(results.map((each) => each.created)).toEqual([true, true]);
      expect(present(results[1]).receipt.status.balanced).toBe(true);
      const bad = yield* s.fails("import_receipts", { book, content: '{"date":"nope"}' });
      expect(bad._tag).toBe("InvalidRequest");

      const again = yield* s.call("import_receipts", {
        book,
        content: JSON.stringify({ date: "2026-10-01", total: 1, externalId: "x1" }),
      });

      expect(present(again[0]).created).toBe(false);
    }),
  );
});

describe("editing receipts", () => {
  it.effect("adds, updates, reorders and deletes lines and adjustments", () =>
    Effect.gen(function* addsUpdatesReordersAndDeletesLines() {
      const { receipt } = yield* create({ total: 600, lines: [{ text: "A", lineTotal: 100 }] });

      let next = yield* s.call("add_receipt_lines", {
        book,
        receipt: receipt.id,
        lines: [{ text: "B", lineTotal: 200 }],
        before: present(receipt.lines[0]).id,
      });

      expect(next.lines.map((line) => [line.position, line.text])).toEqual([
        [1, "B"],
        [2, "A"],
      ]);
      const a = present(next.lines[1]).id;
      next = yield* s.call("update_receipt_line", { book, id: a, quantity: 3, unitPrice: 100 });
      expect(present(next.lines[1]).lineTotal).toBe(300);
      next = yield* s.call("reorder_receipt_lines", { book, receipt: receipt.id, ids: [a] });
      expect(next.lines.map((line) => line.text)).toEqual(["A", "B"]);
      next = yield* s.call("add_receipt_adjustment", {
        book,
        receipt: receipt.id,
        kind: "tax",
        amount: 100,
      });
      expect(next.status.balanced).toBe(true);
      next = yield* s.call("update_receipt_adjustment", {
        book,
        id: present(next.adjustments[0]).id,
        amount: 50,
      });
      expect(next.status.difference).toBe(50);
      next = yield* s.call("delete_receipt_adjustment", {
        book,
        id: present(next.adjustments[0]).id,
      });
      next = yield* s.call("delete_receipt_lines", { book, receipt: receipt.id, ids: [a] });
      expect(next.lines.map((line) => [line.position, line.text])).toEqual([[1, "B"]]);
      next = yield* s.call("update_receipt", {
        book,
        id: receipt.id,
        payee: "Other",
        total: 200,
        time: "09:30",
      });
      expect(next).toMatchObject({ payee: "Other", total: 200, time: "09:30" });
      expect(next.status.balanced).toBe(true);
    }),
  );

  it.effect("undoes a receipt's creation in one step", () =>
    Effect.gen(function* undoesAReceiptSCreationIn() {
      yield* create({ total: 100, lines: [{ text: "A", lineTotal: 100 }] });
      yield* s.call("undo", { book });
      expect((yield* s.call("list_receipts", { book })).total).toBe(0);
      yield* s.call("redo", { book });
      const { receipts } = yield* s.call("list_receipts", { book });
      expect(present(receipts[0]).status.lineCount).toBe(1);
    }),
  );
});

describe("listing receipts", () => {
  it.effect("filters by range, store, text and status flags", () =>
    Effect.gen(function* filtersByRangeStoreTextAnd() {
      const tx = yield* s.call("create_transaction", {
        book,
        account: checking,
        date: "2026-10-05",
        amount: -100,
        payee: "Grocer",
      });

      yield* create({
        date: "2026-10-05",
        total: 100,
        lines: [{ text: "Oat milk", lineTotal: 100, budgetCategoryId: food }],
        payments: [{ transactionId: tx.id }],
      });
      yield* create({
        date: "2026-09-01",
        payee: "Baker",
        total: 300,
        lines: [{ text: "Bread", lineTotal: 250 }],
      });

      const list = (input: Record<string, unknown>) =>
        s
          .call("list_receipts", { book, ...input })
          .pipe(Effect.map((page) => page.receipts.map((each) => each.payee)));

      expect(yield* list({})).toEqual(["Grocer", "Baker"]);
      expect(yield* list({ from: "2026-10-01" })).toEqual(["Grocer"]);
      expect(yield* list({ query: "BREAD" })).toEqual(["Baker"]);
      expect(yield* list({ unbalanced: true })).toEqual(["Baker"]);
      expect(yield* list({ unmatched: true })).toEqual(["Baker"]);
      expect(yield* list({ uncategorized: true })).toEqual(["Baker"]);
      expect(yield* list({ unapplied: true })).toEqual(["Grocer"]);
      const page = yield* s.call("list_receipts", { book, limit: 1, offset: 1 });
      expect(page).toMatchObject({ total: 2, receipts: [{ payee: "Baker" }] });
    }),
  );
});

describe("categories of lines", () => {
  it.effect(
    "resolves a line's budget category through its product and the item-category tree",
    () =>
      Effect.gen(function* resolvesALineSBudgetCategory() {
        const groceries = yield* s.call("create_item_category", {
          book,
          name: "Groceries",
          budgetCategoryId: food,
        });

        const dairy = yield* s.call("create_item_category", {
          book,
          name: "Dairy",
          parentId: groceries.id,
        });

        const milk = yield* s.call("create_product", {
          book,
          name: "Milk",
          itemCategoryId: dairy.id,
          unit: "l",
        });

        const organic = yield* s.call("create_product", {
          book,
          name: "Organic milk 1L",
          parentId: milk.id,
          size: 1,
          sizeUnit: "l",
          unit: "l",
        });

        const { receipt } = yield* create({
          total: 600,
          lines: [
            { text: "ORG MILK", lineTotal: 200, productId: organic.id },
            { text: "SOAP", lineTotal: 300, budgetCategoryId: general },
            { text: "THING", lineTotal: 100 },
          ],
        });

        expect(
          receipt.lines.map((line) => [
            line.effectiveItemCategoryId,
            line.effectiveBudgetCategoryId,
          ]),
        ).toEqual([
          [dairy.id, food],
          [null, general],
          [null, null],
        ]);
        expect(present(receipt.lines[0]).effectiveBudgetCategory).toBe("Food");
        expect(receipt.status).toMatchObject({ categorized: false, uncategorizedLines: 1 });

        const fixed = yield* s.call("update_receipt_line", {
          book,
          id: present(receipt.lines[2]).id,
          itemCategoryId: dairy.id,
        });

        expect(fixed.status.categorized).toBe(true);
      }),
  );
});
