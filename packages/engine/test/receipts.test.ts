import "./purchases-on.ts";
import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Output, Overrides, Scratch } from "./helpers.ts";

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
});

const textsOf = ({ lines }: Output<"get_receipt">) =>
  lines.map((line) => [line.position, line.text]);

const update = (input: BookInput<"update_receipt">) => s.call("update_receipt", { book, ...input });

describe("editing receipts", () => {
  const filled = Effect.fnUntraced(function* filled() {
    const { receipt } = yield* create({
      total: 600,
      notes: "weekly",
      lines: [
        { text: "A", quantity: 2, unitPrice: 50 },
        { text: "B", lineTotal: 200 },
        { text: "C", lineTotal: 300 },
      ],
      adjustments: [
        { kind: "tax", amount: 40, description: "VAT" },
        { kind: "coupon", amount: -40 },
      ],
    });
    const [a, b, c] = receipt.lines.map(({ id }) => id);
    const [tax, coupon] = receipt.adjustments.map(({ id }) => id);
    return {
      receipt,
      a: present(a),
      b: present(b),
      c: present(c),
      tax: present(tax),
      coupon: present(coupon),
    };
  });

  it.effect("changes its header, lines and adjustments in one write and one undo step", () =>
    Effect.gen(function* changesAllInOneWrite() {
      const { receipt, a, b, c, tax, coupon } = yield* filled();
      const next = yield* update({
        id: receipt.id,
        payee: "Other",
        total: 950,
        lines: [
          { text: "D", lineTotal: 250, before: c },
          { id: a, quantity: 3, before: null },
          { id: c, notes: "for the cake" },
        ],
        removeLines: [b],
        adjustments: [
          { kind: "tip", amount: 200, before: tax },
          { id: tax, amount: 50 },
        ],
        removeAdjustments: [coupon],
      });
      expect(next).toMatchObject({
        payee: "Other",
        total: 950,
        notes: "weekly",
        lines: [
          { position: 1, text: "D", lineTotal: 250 },
          { id: c, position: 2, text: "C", lineTotal: 300, notes: "for the cake" },
          { id: a, position: 3, text: "A", quantity: 3, unitPrice: 50, lineTotal: 150 },
        ],
        adjustments: [
          { position: 1, kind: "tip", amount: 200 },
          { id: tax, position: 2, kind: "tax", amount: 50, description: "VAT" },
        ],
        status: { balanced: true },
      });
      yield* s.call("undo", { book });
      expect(yield* s.call("get_receipt", { book, id: receipt.id })).toEqual(receipt);
    }),
  );

  it.effect("places lines before another, last when new, and keeps them when not told", () =>
    Effect.gen(function* placesLines() {
      const { receipt, a, c } = yield* filled();
      const { id } = receipt;
      const added = yield* update({
        id,
        lines: [
          { text: "D", lineTotal: 1 },
          { id: c, before: a },
        ],
      });
      expect(textsOf(added)).toEqual([
        [1, "C"],
        [2, "A"],
        [3, "B"],
        [4, "D"],
      ]);
      const renamed = yield* update({ id, lines: [{ id: a, text: "AA" }] });
      expect(textsOf(renamed)).toEqual([
        [1, "C"],
        [2, "AA"],
        [3, "B"],
        [4, "D"],
      ]);
      expect(present(renamed.lines[1]).lineTotal, "a new text is no new price").toBe(100);
    }),
  );

  type Filled = Effect.Success<ReturnType<typeof filled>>;

  const refused: readonly (readonly [
    string,
    (own: Filled, other: Filled) => Omit<BookInput<"update_receipt">, "id">,
  ])[] = [
    ["a line of another receipt", (_, other) => ({ lines: [{ id: other.a, text: "X" }] })],
    ["deleting a line of another receipt", (_, other) => ({ removeLines: [other.a] })],
    [
      "a place before a line of another receipt",
      ({ a }, other) => ({ lines: [{ id: a, before: other.a }] }),
    ],
    [
      "an adjustment of another receipt",
      (_, other) => ({ adjustments: [{ id: other.tax, amount: 1 }] }),
    ],
    [
      "deleting an adjustment of another receipt",
      (_, other) => ({ removeAdjustments: [other.tax] }),
    ],
    [
      "a line given twice",
      ({ a }) => ({
        lines: [
          { id: a, text: "X" },
          { id: a, text: "Y" },
        ],
      }),
    ],
    [
      "a line both changed and deleted",
      ({ a }) => ({ lines: [{ id: a, text: "X" }], removeLines: [a] }),
    ],
    [
      "a line before one that is deleted",
      ({ a, b }) => ({ lines: [{ id: a, before: b }], removeLines: [b] }),
    ],
    ["a line before itself", ({ a }) => ({ lines: [{ id: a, before: a }] })],
    ["a new line without its text", () => ({ lines: [{ lineTotal: 1 }] })],
    ["a new adjustment without its amount", () => ({ adjustments: [{ kind: "tax" }] })],
  ];

  it.effect.each(refused)("refuses %s, and then changes nothing", ([_, wrong]) =>
    Effect.gen(function* refusesAndChangesNothing() {
      const own = yield* filled();
      const other = yield* filled();
      const input = wrong(own, other);
      const error = yield* s.fails("update_receipt", {
        book,
        id: own.receipt.id,
        notes: "changed",
        ...input,
        lines: [{ text: "New", lineTotal: 1 }, ...(input.lines ?? [])],
      });
      expect(error._tag).toBe("InvalidRequest");
      for (const { receipt } of [own, other]) {
        const {
          duplicates: _own,
          warnings: _says,
          ...after
        } = yield* s.call("get_receipt", {
          book,
          id: receipt.id,
        });
        expect(receipt).toMatchObject(after);
      }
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

      const list = (input: Partial<BookInput<"list_receipts">>) =>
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
        const fixed = yield* s.call("update_receipt", {
          book,
          id: receipt.id,
          lines: [{ id: present(receipt.lines[2]).id, itemCategoryId: dairy.id }],
        });
        expect(fixed.status.categorized).toBe(true);
      }),
  );
});
