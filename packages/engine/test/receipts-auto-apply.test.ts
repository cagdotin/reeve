import "./purchases-on.ts";
import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";
import { withPurchasesOff } from "./purchases.ts";

let s: Scratch;

let book: string;

let checking: string;

let food: string;

let general: string;

let bills: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    const groups = yield* s.call("list_categories", { book });
    const named = (name: string) =>
      present(present(groups[0]).categories.find((c) => c.name === name)).id;
    food = named("Food");
    general = named("General");
    bills = named("Bills");
  }),
);

const turnOn = () => s.call("update_book", { book, autoApplyReceipts: true });

const spend = (amount: number, date = "2026-10-10", payee = "Grocer") =>
  s.call("create_transaction", { book, account: checking, date, amount: -amount, payee });

const receipt = (total: number, input: Partial<BookInput<"create_receipt">> = {}) =>
  s.call("create_receipt", {
    book,
    date: "2026-10-10",
    payee: "Grocer",
    total,
    lines: [
      { text: "Apples", lineTotal: total - 300, budgetCategoryId: food },
      { text: "Soap", lineTotal: 300, budgetCategoryId: general },
    ],
    ...input,
  });

const spent = Effect.fnUntraced(function* spent(category: string) {
  const view = yield* s.call("get_budget", { book, month: "2026-10" });
  return present(present(view.months[0]).categories.find((c) => c.id === category)).spent;
});

const get = (id: string) => s.call("get_receipt", { book, id });

describe("the autoApplyReceipts setting", () => {
  it.effect("is off by default, and then nothing applies itself", () =>
    Effect.gen(function* isOffByDefaultAndThen() {
      expect((yield* s.call("get_book", { book })).settings.autoApplyReceipts).toBe(false);
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      expect(r.status).toMatchObject({ balanced: true, matched: true, categorized: true });
      expect(r.status.applied).toBe(false);
      expect(r.autoApplied).toBe(false);
      expect(yield* spent(food)).toBe(0);
    }),
  );

  it.effect("leaves receipts that are ready when it is turned on to be applied by hand", () =>
    Effect.gen(function* leavesReceiptsThatAreReadyWhen() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      expect((yield* turnOn()).autoApplyReceipts).toBe(true);
      expect((yield* get(r.id)).status.applied).toBe(false);
      yield* s.call("update_receipt", { book, id: r.id, notes: "weekly shop" });
      expect((yield* get(r.id)).status.applied).toBe(false);
    }),
  );
});

describe("with autoApplyReceipts on, a receipt applies itself when a write makes it ready", () => {
  beforeEach(turnOn);
  it.effect("on create_receipt with its payment", () =>
    Effect.gen(function* onCreateReceiptWithItsPayment() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      expect(r.status.applied).toBe(true);
      expect(r.autoApplied).toBe(true);
      expect(present(r.payments[0]).applied).toBe(true);
      expect(yield* spent(food)).toBe(-700);
      expect(yield* spent(general)).toBe(-300);
    }),
  );

  it.effect("on import_receipts", () =>
    Effect.gen(function* onImportReceipts() {
      const tx = yield* spend(1000);
      const [result] = yield* s.call("import_receipts", {
        book,
        content: JSON.stringify({
          date: "2026-10-10",
          payee: "Grocer",
          total: 1000,
          lines: [{ text: "Apples", lineTotal: 1000, budgetCategoryId: food }],
          payments: [{ transactionId: tx.id }],
        }),
      });
      expect(present(result).receipt.status.applied).toBe(true);
      expect(yield* spent(food)).toBe(-1000);
    }),
  );

  it.effect("on link_receipt_payment", () =>
    Effect.gen(function* onLinkReceiptPayment() {
      const tx = yield* spend(1000, "2026-10-10", "Someone");
      const { receipt: r } = yield* receipt(1000);
      expect(r.status).toMatchObject({ matched: false, applied: false });
      const linked = yield* s.call("link_receipt_payment", {
        book,
        receipt: r.id,
        transaction: tx.id,
      });
      expect(linked.status.applied).toBe(true);
      expect(linked.autoApplied).toBe(true);
    }),
  );

  it.effect("on auto_match_receipts", () =>
    Effect.gen(function* onAutoMatchReceipts() {
      const { receipt: r } = yield* receipt(1000);
      const tx = yield* withPurchasesOff(spend(1000, "2026-10-11"));
      const result = yield* s.call("auto_match_receipts", { book });
      expect(result.linked).toEqual([{ receiptId: r.id, transactionId: tx.id, amount: 1000 }]);
      expect((yield* get(r.id)).status.applied).toBe(true);
      expect(yield* spent(general)).toBe(-300);
    }),
  );

  it.effect("on editing a line's budget category", () =>
    Effect.gen(function* onEditingALineSBudget() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, {
        lines: [{ text: "Mystery", lineTotal: 1000 }],
        payments: [{ transactionId: tx.id }],
      });
      expect(r.status.applied).toBe(false);
      const edited = yield* s.call("update_receipt_line", {
        book,
        id: present(r.lines[0]).id,
        budgetCategoryId: bills,
      });
      expect(edited.status.applied).toBe(true);
      expect(yield* spent(bills)).toBe(-1000);
    }),
  );

  it.effect("on adding lines, adding an adjustment or changing the total", () =>
    Effect.gen(function* onAddingLinesAddingAnAdjustment() {
      const one = yield* spend(1100);
      const { receipt: a } = yield* receipt(1100, {
        lines: [{ text: "Apples", lineTotal: 1000, budgetCategoryId: food }],
        payments: [{ transactionId: one.id }],
      });
      expect(a.status.balanced).toBe(false);
      const adjusted = yield* s.call("add_receipt_adjustment", {
        book,
        receipt: a.id,
        kind: "tax",
        amount: 100,
      });
      expect(adjusted.status.applied).toBe(true);
      const two = yield* spend(1200, "2026-10-12");
      const { receipt: b } = yield* receipt(1200, {
        date: "2026-10-12",
        lines: [{ text: "Apples", lineTotal: 1000, budgetCategoryId: food }],
        payments: [{ transactionId: two.id }],
      });
      expect(b.status.applied).toBe(false);
      const added = yield* s.call("add_receipt_lines", {
        book,
        receipt: b.id,
        lines: [{ text: "Soap", lineTotal: 200, budgetCategoryId: general }],
      });
      expect(added.status.applied).toBe(true);
      const three = yield* spend(900, "2026-10-14");
      const { receipt: c } = yield* receipt(1000, {
        date: "2026-10-14",
        payments: [{ transactionId: three.id, amount: 900 }],
      });
      expect(c.status.matched).toBe(false);
      yield* s.call("delete_receipt_lines", { book, receipt: c.id, ids: [present(c.lines[1]).id] });
      yield* s.call("update_receipt_line", { book, id: present(c.lines[0]).id, lineTotal: 900 });
      const totalled = yield* s.call("update_receipt", { book, id: c.id, total: 900 });
      expect(totalled.status.applied).toBe(true);
    }),
  );

  it.effect("on assigning a product whose item category names a budget category", () =>
    Effect.gen(function* onAssigningAProductWhoseItem() {
      const dairy = yield* s.call("create_item_category", {
        book,
        name: "Dairy",
        budgetCategoryId: food,
      });

      const milk = yield* s.call("create_product", {
        book,
        name: "Milk",
        itemCategoryId: dairy.id,
      });
      const tx = yield* spend(500);
      const { receipt: r } = yield* receipt(500, {
        lines: [{ text: "MILK 1L", lineTotal: 500 }],
        payments: [{ transactionId: tx.id }],
      });

      const result = yield* s.call("assign_line_product", {
        book,
        line: present(r.lines[0]).id,
        productId: milk.id,
      });
      expect(result.receipt.status.applied).toBe(true);
      expect(yield* spent(food)).toBe(-500);
    }),
  );

  it.effect("on assigning a product to similar lines on other receipts", () =>
    Effect.gen(function* onAssigningAProductToSimilar() {
      const dairy = yield* s.call("create_item_category", {
        book,
        name: "Dairy",
        budgetCategoryId: food,
      });

      const milk = yield* s.call("create_product", {
        book,
        name: "Milk",
        itemCategoryId: dairy.id,
      });
      const one = yield* spend(500);
      const two = yield* spend(400, "2026-10-12");
      const { receipt: a } = yield* receipt(500, {
        lines: [{ text: "MILK 1L", lineTotal: 500 }],
        payments: [{ transactionId: one.id }],
      });

      const { receipt: b } = yield* receipt(400, {
        date: "2026-10-12",
        lines: [{ text: "milk 1l", lineTotal: 400 }],
        payments: [{ transactionId: two.id }],
      });

      yield* s.call("assign_line_product", {
        book,
        line: present(a.lines[0]).id,
        productId: milk.id,
        applyToSimilar: true,
      });
      expect((yield* get(a.id)).status.applied).toBe(true);
      expect((yield* get(b.id)).status.applied).toBe(true);
    }),
  );

  it.effect("on a product's item category or an item category's budget category changing", () =>
    Effect.gen(function* onAProductSItemCategory() {
      const dairy = yield* s.call("create_item_category", { book, name: "Dairy" });
      const milk = yield* s.call("create_product", { book, name: "Milk" });
      const tx = yield* spend(500);
      const { receipt: r } = yield* receipt(500, {
        lines: [{ text: "MILK", lineTotal: 500, productId: milk.id }],
        payments: [{ transactionId: tx.id }],
      });
      yield* s.call("update_product", { book, id: milk.id, itemCategoryId: dairy.id });
      expect((yield* get(r.id)).status.applied).toBe(false);
      yield* s.call("update_item_category", { book, id: dairy.id, budgetCategoryId: food });
      const after = yield* get(r.id);
      expect(after.status.applied).toBe(true);
      expect(after.autoApplied).toBe(true);
      expect(yield* spent(food)).toBe(-500);
    }),
  );

  it.effect("re-applies a receipt it applied when a later edit changes the split", () =>
    Effect.gen(function* reAppliesAReceiptItApplied() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      expect(yield* spent(general)).toBe(-300);
      const edited = yield* s.call("update_receipt_line", {
        book,
        id: present(r.lines[1]).id,
        budgetCategoryId: bills,
      });
      expect(edited.status.applied).toBe(true);
      expect(yield* spent(general)).toBe(0);
      expect(yield* spent(bills)).toBe(-300);
    }),
  );

  it.effect("undoes the triggering write and the apply in one step", () =>
    Effect.gen(function* undoesTheTriggeringWriteAndThe() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, {
        lines: [{ text: "Mystery", lineTotal: 1000 }],
        payments: [{ transactionId: tx.id }],
      });

      yield* s.call("update_receipt_line", {
        book,
        id: present(r.lines[0]).id,
        budgetCategoryId: bills,
      });
      expect(yield* spent(bills)).toBe(-1000);
      yield* s.call("undo", { book });
      const undone = yield* get(r.id);
      expect(present(undone.lines[0]).budgetCategoryId).toBe(null);
      expect(undone.status.applied).toBe(false);
      expect(yield* spent(bills)).toBe(0);
      yield* s.call("redo", { book });
      expect((yield* get(r.id)).status.applied).toBe(true);
      expect(yield* spent(bills)).toBe(-1000);
    }),
  );
});

describe("with autoApplyReceipts on, nothing applies", () => {
  beforeEach(turnOn);
  it.effect("while a receipt is unbalanced, uncategorized or unpaid", () =>
    Effect.gen(function* whileAReceiptIsUnbalancedUncategorized() {
      const one = yield* spend(1000);
      const unbalanced = yield* receipt(1000, {
        lines: [{ text: "Apples", lineTotal: 900, budgetCategoryId: food }],
        payments: [{ transactionId: one.id }],
      });
      expect(unbalanced.receipt.status.applied).toBe(false);
      const two = yield* spend(800, "2026-10-12");
      const uncategorized = yield* receipt(800, {
        date: "2026-10-12",
        lines: [{ text: "Mystery", lineTotal: 800 }],
        payments: [{ transactionId: two.id }],
      });
      expect(uncategorized.receipt.status.applied).toBe(false);
      const unpaid = yield* receipt(1000);
      expect(unpaid.receipt.status).toMatchObject({ matched: false, applied: false });
      expect(yield* spent(food)).toBe(0);
    }),
  );

  it.effect("for a receipt paid by several transactions", () =>
    Effect.gen(function* forAReceiptPaidBySeveral() {
      const one = yield* spend(600);
      const two = yield* spend(400, "2026-10-11");
      const { receipt: r } = yield* receipt(1000, {
        payments: [
          { transactionId: one.id, amount: 600 },
          { transactionId: two.id, amount: 400 },
        ],
      });
      expect(r.status).toMatchObject({ matched: true, categorized: true, applied: false });
      expect(yield* spent(food)).toBe(0);
    }),
  );

  it.effect("for a transaction that pays several receipts", () =>
    Effect.gen(function* forATransactionThatPaysSeveral() {
      const tx = yield* spend(2000);
      const { receipt: one } = yield* receipt(1000, {
        payments: [{ transactionId: tx.id, amount: 1000 }],
      });
      expect(
        one.status.applied,
        "Alone on the transaction it applies, the rest staying Uncategorized.",
      ).toBe(true);
      expect(yield* spent(food)).toBe(-700);
      const { receipt: two } = yield* receipt(1000, {
        payments: [{ transactionId: tx.id, amount: 1000 }],
      });
      expect(two.status).toMatchObject({ matched: true, applied: false });
      expect((yield* get(one.id)).status.applied).toBe(false);
      expect(yield* spent(food)).toBe(-700);
    }),
  );

  it.effect("where applying by hand would refuse, and the write still succeeds", () =>
    Effect.gen(function* whereApplyingByHandWouldRefuse() {
      const tx = yield* s.call("create_transaction", {
        book,
        account: checking,
        date: "2026-10-10",
        amount: -5000,
        payee: "Grocer",
        splits: [
          { category: general, amount: -2500 },
          { category: bills, amount: -2500 },
        ],
      });
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      expect(r.status).toMatchObject({ matched: true, categorized: true, applied: false });
      expect(yield* spent(bills)).toBe(-2500);
    }),
  );

  it.effect("over a transaction split by hand after the receipt was applied", () =>
    Effect.gen(function* overATransactionSplitByHand() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      expect(r.autoApplied).toBe(true);
      yield* s.call("update_transaction", {
        book,
        id: tx.id,
        account: checking,
        splits: [
          { category: food, amount: -500 },
          { category: bills, amount: -500 },
        ],
      });
      const diverged = yield* get(r.id);
      expect(diverged.status.applied).toBe(false);
      expect(diverged.autoApplied).toBe(false);
      const edited = yield* s.call("update_receipt_line", {
        book,
        id: present(r.lines[1]).id,
        budgetCategoryId: general,
        notes: "still Soap",
      });
      expect(edited.status.applied).toBe(false);
      expect(yield* spent(bills)).toBe(-500);
      expect(yield* spent(food)).toBe(-500);
      const applied = yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
      expect(applied.receipt.status.applied).toBe(true);
      expect(applied.receipt.autoApplied).toBe(false);
      expect(yield* spent(bills)).toBe(0);
    }),
  );
});

const byHand = () =>
  s.call("create_transaction", {
    book,
    account: checking,
    date: "2026-10-10",
    amount: -1000,
    payee: "Grocer",
    splits: [
      { category: bills, amount: -300, memo: "for a friend" },
      { category: bills, amount: -700 },
    ],
  });

describe("with autoApplyReceipts on, a split made by hand stays", () => {
  beforeEach(turnOn);

  it.effect("when its receipt is matched or linked, until a person applies it", () =>
    Effect.gen(function* whenItsReceiptIsMatchedOr() {
      const { receipt: r } = yield* receipt(1000);
      const tx = yield* withPurchasesOff(byHand());
      expect((yield* s.call("auto_match_receipts", { book })).linked).toHaveLength(1);
      expect((yield* get(r.id)).status).toMatchObject({ matched: true, applied: false });
      expect(yield* s.call("get_transaction", { book, id: tx.id })).toEqual(tx);
      yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
      expect(yield* spent(bills)).toBe(0);
    }),
  );

  it.effect("when a receipt applied before it is edited into pieces and back", () =>
    Effect.gen(function* whenAReceiptAppliedBeforeIt() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      yield* s.call("update_transaction", {
        book,
        id: tx.id,
        account: checking,
        splits: [
          { category: food, amount: -500 },
          { category: bills, amount: -500 },
        ],
      });
      const line = present(r.lines[1]).id;
      yield* s.call("update_receipt_line", { book, id: line, lineTotal: 200 });
      yield* s.call("update_receipt_line", { book, id: line, lineTotal: 300 });
      expect((yield* get(r.id)).status).toMatchObject({ balanced: true, applied: false });
      expect(yield* spent(bills)).toBe(-500);
    }),
  );

  it.effect("but a split the receipt itself made follows the receipt", () =>
    Effect.gen(function* butASplitTheReceiptItself() {
      const tx = yield* spend(1000);
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      yield* s.call("update_receipt_line", { book, id: present(r.lines[0]).id, lineTotal: 600 });
      yield* s.call("update_receipt_line", { book, id: present(r.lines[1]).id, lineTotal: 400 });
      expect((yield* get(r.id)).status.applied).toBe(true);
      expect(yield* spent(general)).toBe(-400);
    }),
  );
});

describe("a category an item category gave to an applied receipt", () => {
  const applied = Effect.fnUntraced(function* applied() {
    const drinks = yield* s.call("create_item_category", {
      book,
      name: "Drinks",
      budgetCategoryId: food,
    });
    const juice = yield* s.call("create_product", {
      book,
      name: "Juice",
      itemCategoryId: drinks.id,
    });
    const tx = yield* spend(500);
    const { receipt: r } = yield* receipt(500, {
      lines: [{ text: "JUICE", lineTotal: 500, productId: juice.id }],
      payments: [{ transactionId: tx.id }],
    });
    yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
    return { drinks, juice, tx, line: present(r.lines[0]).id, receipt: r.id };
  });

  it.effect.each([false, true])(
    "stays when the item category moves to another budget category (auto-apply %s)",
    (automatic) =>
      Effect.gen(function* staysWhenTheItemCategoryMoves() {
        yield* s.call("update_book", { book, autoApplyReceipts: automatic });
        const old = yield* applied();
        const before = yield* s.call("get_transaction", { book, id: old.tx.id });
        yield* s.call("update_item_category", {
          book,
          id: old.drinks.id,
          budgetCategoryId: bills,
        });
        expect(yield* s.call("get_transaction", { book, id: old.tx.id })).toEqual(before);
        expect((yield* get(old.receipt)).status.applied).toBe(true);
        const { receipt: next } = yield* receipt(700, {
          lines: [{ text: "JUICE", lineTotal: 700, productId: old.juice.id }],
        });
        expect(
          present(next.lines[0]).effectiveBudgetCategoryId,
          "a new receipt takes the new category",
        ).toBe(bills);
      }),
  );

  it.effect("goes when a person gives the line another product", () =>
    Effect.gen(function* goesWhenAPersonGivesThe() {
      const old = yield* applied();
      const cleaning = yield* s.call("create_item_category", {
        book,
        name: "Cleaning",
        budgetCategoryId: general,
      });
      const soap = yield* s.call("create_product", {
        book,
        name: "Soap",
        itemCategoryId: cleaning.id,
      });
      const { receipt: r } = yield* s.call("assign_line_product", {
        book,
        line: old.line,
        productId: soap.id,
      });
      expect(present(r.lines[0]).effectiveBudgetCategoryId).toBe(general);
    }),
  );

  it.effect("follows a deleted budget category to the one its money went to", () =>
    Effect.gen(function* followsADeletedBudgetCategoryTo() {
      const old = yield* applied();
      yield* s.call("delete_category", { book, id: food, transferCategory: bills });
      const read = yield* get(old.receipt);
      expect(present(read.lines[0]).effectiveBudgetCategoryId).toBe(bills);
      expect(read.status.applied).toBe(true);
    }),
  );
});
