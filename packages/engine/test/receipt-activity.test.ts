import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { addDays, format, parseISO } from "date-fns";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Overrides, Scratch } from "./helpers.ts";

const daysAgo = (days: number) => format(addDays(parseISO(today()), -days), "yyyy-MM-dd");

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

const receipt = Effect.fnUntraced(function* receipt(
  input: Overrides<"create_receipt", "date" | "payee">,
) {
  return (yield* s.call("create_receipt", { book, date: daysAgo(1), payee: "Grocer", ...input }))
    .receipt;
});

const paying = (amount: number, date = daysAgo(1)) =>
  s.call("create_transaction", {
    book,
    account: checking,
    date,
    amount: -amount,
    payee: "Grocer",
    category: food,
  });

const everyStage = Effect.fnUntraced(function* everyStage() {
  yield* receipt({ total: 1000, lines: [{ text: "Off", lineTotal: 880, budgetCategoryId: food }] });
  yield* receipt({
    total: 500,
    lines: [{ text: "Unpaid", lineTotal: 500, budgetCategoryId: food }],
  });
  const a = yield* paying(700);
  yield* receipt({
    total: 700,
    lines: [{ text: "No category", lineTotal: 700 }],
    payments: [{ transactionId: a.id }],
  });
  const b = yield* paying(300);
  const ready = yield* receipt({
    total: 300,
    lines: [{ text: "Ready", lineTotal: 300, budgetCategoryId: general }],
    payments: [{ transactionId: b.id }],
  });
  const c = yield* paying(200);
  const done = yield* receipt({
    total: 200,
    lines: [{ text: "Done", lineTotal: 200, budgetCategoryId: general }],
    payments: [{ transactionId: c.id }],
  });
  yield* s.call("apply_receipt_to_transaction", { book, id: done.id });
  return { ready, done };
});

describe("receipt_activity", () => {
  it.effect("puts each receipt at the first step it has not done, and lists the same ones", () =>
    Effect.gen(function* putsEachReceiptAtTheFirst() {
      yield* everyStage();
      const { pipeline, summary } = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(pipeline).toEqual({ balance: 1, match: 1, categorize: 1, apply: 1, finished: 1 });
      expect(summary.receipts).toBe(5);
      for (const stage of ["balance", "match", "categorize", "apply", "finished"] as const) {
        const { total } = yield* s.call("list_receipts", { book, stage });
        expect(total).toBe(1);
      }
      expect((yield* s.call("list_receipts", { book, stage: "unfinished" })).total).toBe(4);
    }),
  );

  it.effect("marks an unpaid receipt whose payment is there but needs a person to say so", () =>
    Effect.gen(function* marksAnUnpaidReceiptWhosePayment() {
      yield* paying(700);
      yield* paying(700);
      const { id } = yield* receipt({ total: 700 });
      yield* receipt({ total: 900 });
      yield* receipt({ total: 800, paidOutside: "cash" });
      const rows = (yield* s.call("list_receipts", { book })).receipts;
      expect(rows.filter((each) => each.paymentFound).map((each) => each.id)).toEqual([id]);
      const found = yield* s.call("list_receipts", { book, check: "payment_found" });
      expect(found.receipts.map((each) => each.id)).toEqual([id]);
      const { attention } = yield* s.call("receipt_activity", { book });
      expect(attention).toMatchObject({ paymentFound: 1 });
    }),
  );

  it.effect("nets refunds out of spent and leaves them out of the average basket", () =>
    Effect.gen(function* netsRefundsOutOfSpentAnd() {
      yield* receipt({ total: 1000 });
      yield* receipt({ total: 2000 });
      yield* receipt({ total: -500 });
      const { summary } = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(summary).toMatchObject({
        receipts: 3,
        purchases: 2,
        spent: 2500,
        refunds: 500,
        average: 1500,
      });
    }),
  );

  it.effect("compares with as many days before the range", () =>
    Effect.gen(function* comparesWithAsManyDaysBefore() {
      yield* receipt({ total: 1000, date: daysAgo(5) });
      yield* receipt({ total: 400, date: daysAgo(15) });
      yield* receipt({ total: 900, date: daysAgo(25) });
      const { summary } = yield* s.call("receipt_activity", { book, since: daysAgo(10) });
      expect(summary.spent).toBe(1000);
      expect(present(summary.previous).spent).toBe(400);
      const all = yield* s.call("receipt_activity", { book });
      expect(all.summary.spent).toBe(2300);
      expect(all.summary.previous).toBeNull();
    }),
  );

  it.effect("ranks stores by what was paid and shows what the ledger records there", () =>
    Effect.gen(function* ranksStoresByWhatWasPaid() {
      yield* receipt({ total: 1000, payee: "Big" });
      yield* receipt({ total: 200, payee: "Small" });
      yield* receipt({ total: 150, payee: null });
      yield* s.call("create_transaction", {
        book,
        account: checking,
        date: daysAgo(2),
        amount: -4000,
        payee: "Big",
        category: food,
      });
      const { stores } = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(stores.map((each) => [each.name, each.spent, each.recorded])).toEqual([
        ["Big", 1000, 4000],
        ["Small", 200, 0],
        ["No store", 150, 0],
      ]);
    }),
  );

  it.effect("spreads a receipt's total over its lines by top-level item category", () =>
    Effect.gen(function* spreadsAReceiptSTotalOver() {
      const top = yield* s.call("create_item_category", { book, name: "Groceries" });
      const dairy = yield* s.call("create_item_category", {
        book,
        name: "Dairy",
        parentId: top.id,
      });

      yield* receipt({
        total: 1100,
        lines: [
          { text: "Milk", lineTotal: 500, itemCategoryId: dairy.id },
          { text: "Thing", lineTotal: 500 },
        ],
        adjustments: [{ kind: "tax", amount: 100 }],
      });
      yield* receipt({ total: 900 });
      const { categories, unitemized } = yield* s.call("receipt_activity", {
        book,
        since: daysAgo(30),
      });

      expect(categories.map((each) => [each.name, each.spent, each.lines])).toEqual([
        ["Groceries", 550, 1],
        ["No item category", 550, 1],
      ]);
      expect(unitemized).toBe(900);
      const within = yield* s.call("list_receipts", { book, itemCategoryId: top.id });
      expect(within.total).toBe(1);
      expect((yield* s.call("list_receipts", { book, noItemCategory: true })).total).toBe(1);
    }),
  );

  it.effect(
    "says how much recorded spending has receipts behind it, by the transaction's day",
    () =>
      Effect.gen(function* saysHowMuchRecordedSpendingHas() {
        const tx = yield* paying(3000, daysAgo(2));
        yield* paying(7000, daysAgo(3));
        yield* paying(9999, daysAgo(60));
        yield* receipt({ total: 3000, date: daysAgo(40), payments: [{ transactionId: tx.id }] });
        yield* receipt({ total: 1000 });
        yield* receipt({ total: -300 });
        const { coverage } = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
        expect(coverage).toEqual({ recorded: 10_000, covered: 3000, unlinked: 1000 });
      }),
  );

  it.effect("counts open checks across the book, each as many as its list holds", () =>
    Effect.gen(function* countsOpenChecksAcrossTheBook() {
      yield* receipt({ total: 1000, date: daysAgo(200) });
      yield* receipt({
        total: 1000,
        lines: [
          { text: "Off", lineTotal: 880 },
          { text: "Priced", quantity: 2, unitPrice: 50, lineTotal: 110 },
        ],
      });
      yield* everyStage();
      const { attention } = yield* s.call("receipt_activity", { book, since: daysAgo(10) });
      expect(attention).toEqual({
        off: 2,
        offAmount: 120 + 10,
        noLines: 1,
        noPayment: 4,
        paymentFound: 0,
        uncategorizedLines: 2,
        uncategorizedLineCount: 3,
        unapplied: 1,
        possibleDuplicates: 2,
        lineMismatch: 1,
        old: 1,
        oldDays: 30,
      });

      const counted = [
        ["off", attention.off],
        ["no_lines", attention.noLines],
        ["no_payment", attention.noPayment],
        ["uncategorized_lines", attention.uncategorizedLines],
        ["unapplied", attention.unapplied],
        ["possible_duplicate", attention.possibleDuplicates],
        ["line_mismatch", attention.lineMismatch],
        ["old", attention.old],
      ] as const;
      for (const [check, count] of counted) {
        expect((yield* s.call("list_receipts", { book, check })).total).toBe(count);
      }
    }),
  );

  it.effect("lists months with what stands unfinished today", () =>
    Effect.gen(function* listsMonthsWithWhatStandsUnfinished() {
      yield* receipt({ total: 1000, date: today() });
      const { months, unfinished, total, earliest } = yield* s.call("receipt_activity", { book });
      expect(months).toHaveLength(12);
      expect(months.at(-1)).toMatchObject({ receipts: 1, spent: 1000, unfinished: 1 });
      expect([unfinished, total, earliest]).toEqual([1, 1, today()]);
    }),
  );

  it.effect("compares with a period as long as the range, its first day included", () =>
    Effect.gen(function* comparesWithAPeriodAsLong() {
      yield* receipt({ total: 100, date: daysAgo(21) });
      yield* receipt({ total: 900, date: daysAgo(22) });
      const { summary } = yield* s.call("receipt_activity", { book, since: daysAgo(10) });
      expect(present(summary.previous).spent).toBe(100);
    }),
  );

  it.effect("covers only what a transaction posts to expense accounts", () =>
    Effect.gen(function* coversOnlyWhatATransactionPosts() {
      const groups = yield* s.call("list_categories", { book });
      const income = present(
        groups.flatMap((group) => group.categories).find((c) => c.isIncome || c.name === "Income"),
      ).id;
      const onCategory = (amount: number, category: string) =>
        s.call("create_transaction", {
          book,
          account: checking,
          date: daysAgo(1),
          amount,
          payee: "Grocer",
          category,
        });
      const purchase = yield* onCategory(-1000, food);
      yield* receipt({ total: 1000, payments: [{ transactionId: purchase.id }] });
      const before = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(before.coverage).toMatchObject({ recorded: 1000, covered: 1000 });
      const refund = yield* onCategory(400, income);
      yield* receipt({ total: -400, payments: [{ transactionId: refund.id }] });
      const afterRefund = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(afterRefund.coverage).toMatchObject({ recorded: 1000, covered: 1000 });
      const odd = yield* onCategory(-800, income);
      yield* receipt({ total: 800, payments: [{ transactionId: odd.id }] });
      const afterOdd = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(afterOdd.coverage.covered).toBeLessThanOrEqual(afterOdd.coverage.recorded);
      expect(afterOdd.coverage).toMatchObject({ covered: 1000 });
      const realRefund = yield* onCategory(300, food);
      yield* receipt({ total: -300, payments: [{ transactionId: realRefund.id }] });
      const net = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(net.coverage).toMatchObject({ recorded: 700, covered: 700 });
    }),
  );

  it.effect("names every category in the months, in the range or not", () =>
    Effect.gen(function* namesEveryCategoryInTheMonths() {
      const dairy = yield* s.call("create_item_category", { book, name: "Dairy" });
      yield* receipt({
        total: 500,
        date: daysAgo(200),
        lines: [{ text: "Milk", lineTotal: 500, itemCategoryId: dairy.id }],
      });

      const { months, categories } = yield* s.call("receipt_activity", {
        book,
        since: daysAgo(90),
      });
      expect(categories).toEqual([]);
      const parts = months.flatMap((month) => month.categories);
      expect(parts).toEqual([{ id: dairy.id, name: "Dairy", spent: 500 }]);
    }),
  );

  it.effect("reads an empty book", () =>
    Effect.gen(function* readsAnEmptyBook() {
      const overview = yield* s.call("receipt_activity", { book, since: daysAgo(30) });
      expect(overview.total).toBe(0);
      expect(overview.earliest).toBeNull();
      expect(overview.summary.average).toBe(0);
    }),
  );
});

describe("linking a payment by default", () => {
  it.effect("never invents an amount for a receipt already paid", () =>
    Effect.gen(function* neverInventsAnAmountForA() {
      const a = yield* paying(100);
      const paid = yield* receipt({ total: 100, payments: [{ transactionId: a.id }] });
      const b = yield* paying(250);
      expect(
        (yield* Effect.flip(
          s.call("link_receipt_payment", { book, receipt: paid.id, transaction: b.id }),
        )).message,
      ).toMatch(/nothing/iu);
      const read = yield* s.call("get_receipt", { book, id: paid.id });
      expect(read.status.paidAmount).toBe(100);
    }),
  );

  it.effect("still takes what is left, and what a smaller transaction has", () =>
    Effect.gen(function* stillTakesWhatIsLeftAnd() {
      const small = yield* paying(60);
      const open = yield* receipt({ total: 100 });
      const first = yield* s.call("link_receipt_payment", {
        book,
        receipt: open.id,
        transaction: small.id,
      });
      expect(first.status.paidAmount).toBe(60);
      const big = yield* paying(500);
      const second = yield* s.call("link_receipt_payment", {
        book,
        receipt: open.id,
        transaction: big.id,
      });
      expect(second.status.paidAmount).toBe(100);
    }),
  );

  it.effect("finishes a cash purchase through a transaction on a cash account", () =>
    Effect.gen(function* finishesACashPurchaseThroughA() {
      const cash = (yield* s.call("create_account", { book, name: "Cash", balance: 10_000 })).id;
      const tx = yield* s.call("create_transaction", {
        book,
        account: cash,
        date: daysAgo(1),
        amount: -870,
        payee: "Flea market",
        category: food,
      });

      const flea = yield* receipt({
        total: 870,
        payee: "Flea market",
        lines: [
          { text: "Lamp", lineTotal: 500, budgetCategoryId: general },
          { text: "Plate", lineTotal: 370, budgetCategoryId: food },
        ],
      });
      yield* s.call("link_receipt_payment", { book, receipt: flea.id, transaction: tx.id });
      yield* s.call("apply_receipt_to_transaction", { book, id: flea.id });
      const { status } = yield* s.call("get_receipt", { book, id: flea.id });
      expect(status).toMatchObject({
        balanced: true,
        matched: true,
        categorized: true,
        applied: true,
      });
      const { pipeline } = yield* s.call("receipt_activity", { book });
      expect(pipeline.finished).toBe(1);
    }),
  );
});

describe("list_receipts paging and sorting", () => {
  it.effect("sorts across pages on the server", () =>
    Effect.gen(function* sortsAcrossPagesOnTheServer() {
      yield* receipt({ total: 300, payee: "Beta", date: daysAgo(3) });
      yield* receipt({ total: 100, payee: "Alpha", date: daysAgo(1) });
      yield* receipt({ total: 200, payee: "Gamma", date: daysAgo(2) });
      const names = Effect.fnUntraced(function* names(input: Partial<BookInput<"list_receipts">>) {
        return (yield* s.call("list_receipts", { book, ...input })).receipts.map(
          (each) => each.payee,
        );
      });
      expect(yield* names({})).toEqual(["Alpha", "Gamma", "Beta"]);
      expect(yield* names({ sort: "date", descending: false })).toEqual(["Beta", "Gamma", "Alpha"]);
      expect(yield* names({ sort: "total", descending: true, limit: 1 })).toEqual(["Beta"]);
      expect(yield* names({ sort: "total", descending: true, limit: 1, offset: 1 })).toEqual([
        "Gamma",
      ]);
      expect(yield* names({ sort: "store" })).toEqual(["Alpha", "Beta", "Gamma"]);
    }),
  );

  it.effect("takes receipts without a store as well as named stores", () =>
    Effect.gen(function* takesReceiptsWithoutAStoreAs() {
      const big = yield* receipt({ total: 100, payee: "Big" });
      yield* receipt({ total: 200, payee: "Small" });
      yield* receipt({ total: 300, payee: null });
      const { total } = yield* s.call("list_receipts", {
        book,
        noStore: true,
        payeeIds: [present(big.payeeId)],
      });
      expect(total).toBe(2);
      expect((yield* s.call("list_receipts", { book, noStore: true })).total).toBe(1);
    }),
  );
});

describe("a receipt's total", () => {
  it.effect("can't be zero when created, imported or changed", () =>
    Effect.gen(function* canTBeZeroWhenCreated() {
      expect((yield* Effect.flip(receipt({ total: 0 }))).message).toMatch(/can't be zero/u);
      const kept = yield* receipt({ total: 500 });
      expect(
        (yield* Effect.flip(s.call("update_receipt", { book, id: kept.id, total: 0 }))).message,
      ).toMatch(/can't be zero/u);
      const read = yield* s.call("get_receipt", { book, id: kept.id });
      expect(read.total).toBe(500);
      expect((yield* s.call("list_receipts", { book })).total).toBe(1);
    }),
  );

  it.effect("can be a refund", () =>
    Effect.gen(function* canBeARefund() {
      expect((yield* receipt({ total: -500 })).total).toBe(-500);
    }),
  );
});

describe("a range with a last day", () => {
  it.effect("leaves out what came after it, and compares with as many days before", () =>
    Effect.gen(function* leavesOutWhatCameAfterIt() {
      yield* receipt({ date: daysAgo(40), total: 100 });
      yield* receipt({ date: daysAgo(25), total: 200 });
      yield* receipt({ date: daysAgo(15), total: 400 });
      yield* receipt({ date: daysAgo(5), total: 800 });
      const overview = yield* s.call("receipt_activity", {
        book,
        since: daysAgo(20),
        until: daysAgo(10),
      });

      expect(
        overview.summary.spent,
        "receipts 40, 25, 15 and 5 days ago fall before the period before, in the period before, in the range and after it",
      ).toBe(400);
      expect(overview.summary.previous?.spent).toBe(200);
    }),
  );

  it.effect("keeps ledger spending to the range", () =>
    Effect.gen(function* keepsLedgerSpendingToTheRange() {
      const inside = yield* paying(300, daysAgo(15));
      yield* paying(700, daysAgo(5));
      yield* receipt({ date: daysAgo(15), total: 300, payments: [{ transactionId: inside.id }] });
      const overview = yield* s.call("receipt_activity", {
        book,
        since: daysAgo(20),
        until: daysAgo(10),
      });
      expect(overview.coverage.covered).toBe(overview.coverage.recorded);
    }),
  );
});
