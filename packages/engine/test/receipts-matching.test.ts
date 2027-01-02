import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { beforeSettling } from "./before-settling.ts";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let file: string;

let checking: string;

let card: string;

let food: string;

let general: string;

let bills: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    ({ id: book, file } = yield* s.call("create_book", { name: "Test" }));
    checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    card = (yield* s.call("create_account", { book, name: "Card", type: "liability" })).id;
    const groups = yield* s.call("list_categories", { book });
    const named = (name: string) =>
      present(present(groups[0]).categories.find((c) => c.name === name)).id;
    food = named("Food");
    general = named("General");
    bills = named("Bills");
  }),
);

const spend = (amount: number, date: string, payee: string | null = "Grocer", account = checking) =>
  s.call("create_transaction", { book, account, date, amount: -amount, payee });

const receipt = (total: number, input: Partial<BookInput<"create_receipt">> = {}) =>
  s.call("create_receipt", {
    book,
    date: "2026-10-10",
    payee: "Grocer",
    total,
    lines: [{ text: "Item", lineTotal: total, budgetCategoryId: food }],
    ...input,
  });

const spendUnseen = (...given: Parameters<typeof spend>) => beforeSettling(file, spend(...given));

const linkersOf = (id: string) =>
  s
    .call("get_receipt", { book, id })
    .pipe(Effect.map(({ payments }) => payments.map(({ linkedBy }) => linkedBy)));

const suggestionsFor = (id: string) => s.call("suggest_receipt_matches", { book, id });

describe("match suggestions", () => {
  it.effect("ranks exact amounts, near days and the same payee, with reasons", () =>
    Effect.gen(function* ranksExactAmountsNearDaysAnd() {
      const { receipt: waiting } = yield* receipt(4250);
      const exact = yield* spendUnseen(4250, "2026-10-11");
      const later = yield* spend(4250, "2026-10-18", "Someone");
      const tip = yield* spend(5000, "2026-10-10");
      yield* spend(4250, "2026-10-01");
      yield* spend(4250, "2026-10-21");
      yield* spend(9999, "2026-10-10");
      const suggestions = yield* suggestionsFor(waiting.id);
      expect(suggestions.map((each) => each.transactionId)).toEqual([exact.id, tip.id, later.id]);
      expect(suggestions[0]).toMatchObject({
        amountMatch: "exact",
        sure: true,
        days: 1,
        amount: -4250,
        account: "Checking",
      });
      expect(present(suggestions[0]).reasons).toEqual(["same amount", "1 day after", "same payee"]);
      expect(suggestions[1]).toMatchObject({ amountMatch: "tip", sure: false });
      expect(present(suggestions[2]).sure).toBe(false);
    }),
  );

  it.effect("matches a payee by a similar name and on liability accounts", () =>
    Effect.gen(function* matchesAPayeeByASimilar() {
      const { receipt: waiting } = yield* receipt(1000);
      const tx = yield* spendUnseen(1000, "2026-10-10", "GROCER STORE #12", card);
      const suggestions = yield* suggestionsFor(waiting.id);
      expect(suggestions[0]).toMatchObject({ transactionId: tx.id, sure: true });
      expect(present(suggestions[0]).reasons).toContain("similar payee");
    }),
  );

  it.effect("leaves out transactions other receipts fully claim", () =>
    Effect.gen(function* leavesOutTransactionsOtherReceiptsFully() {
      const tx = yield* spend(3000, "2026-10-10");
      yield* receipt(3000, { payments: [{ transactionId: tx.id }] });
      const other = yield* receipt(3000);
      expect(other.suggestions).toEqual([]);
      const shared = yield* spend(5000, "2026-10-10");
      yield* receipt(2000, { payments: [{ transactionId: shared.id }] });
      const rest = yield* receipt(3000);
      expect(rest.suggestions[0]).toMatchObject({
        transactionId: shared.id,
        claimed: 2000,
        amountMatch: "exact",
      });
    }),
  );

  it.effect("ignores transfers between accounts", () =>
    Effect.gen(function* ignoresTransfersBetweenAccounts() {
      yield* s.call("create_transaction", {
        book,
        account: checking,
        date: "2026-10-10",
        amount: -1000,
        transferAccount: card,
      });
      expect((yield* receipt(1000)).suggestions).toEqual([]);
    }),
  );
});

describe("payments", () => {
  it.effect("links and unlinks transactions, with the amount defaulting to what is left", () =>
    Effect.gen(function* linksAndUnlinksTransactionsWithThe() {
      const a = yield* spend(600, "2026-10-10");
      const b = yield* spend(900, "2026-10-10", "Grocer", card);
      const { receipt: r } = yield* receipt(1000);
      let next = yield* s.call("link_receipt_payment", { book, receipt: r.id, transaction: a.id });
      expect(next.payments).toEqual([
        expect.objectContaining({ transactionId: a.id, amount: 600, transactionAmount: -600 }),
      ]);
      expect(next.status).toMatchObject({ paidAmount: 600, matched: false });
      expect(next.warnings.map((w) => w.code)).toContain("unpaid");
      next = yield* s.call("link_receipt_payment", { book, receipt: r.id, transaction: b.id });
      expect(present(next.payments[1]).amount).toBe(400);
      expect(next.status.matched).toBe(true);
      yield* receipt(5000);
      const of = yield* s.call("list_receipts", { book, transaction: b.id });
      expect(of).toEqual({
        receipts: [
          expect.objectContaining({
            id: r.id,
            payments: [
              { transactionId: a.id, amount: 600 },
              { transactionId: b.id, amount: 400 },
            ],
          }),
        ],
        total: 1,
      });
      const marks = yield* s.call("transactions_with_receipts", { book, account: card });
      expect(marks).toEqual([{ transactionId: b.id, receiptIds: [r.id], applied: false }]);
      next = yield* s.call("unlink_receipt_payment", { book, receipt: r.id, transaction: a.id });
      expect(next.status.paidAmount).toBe(400);
    }),
  );

  it.effect("refuses more than the transaction has free, the wrong direction and transfers", () =>
    Effect.gen(function* refusesMoreThanTheTransactionHas() {
      const tx = yield* spend(500, "2026-10-10");
      const deposit = yield* s.call("create_transaction", {
        book,
        account: checking,
        date: "2026-10-10",
        amount: 500,
      });
      const { receipt: r } = yield* receipt(1000);
      expect(
        (yield* s.fails("link_receipt_payment", {
          book,
          receipt: r.id,
          transaction: tx.id,
          amount: 600,
        }))._tag,
      ).toBe("InvalidRequest");
      expect(
        (yield* s.fails("link_receipt_payment", { book, receipt: r.id, transaction: deposit.id }))
          ._tag,
      ).toBe("InvalidRequest");
    }),
  );

  it.effect("drops the link when the transaction is deleted, and follows a merge", () =>
    Effect.gen(function* dropsTheLinkWhenTheTransaction() {
      const tx = yield* spend(1000, "2026-10-10");
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      const copy = yield* spend(1000, "2026-10-10");
      yield* s.call("merge_transactions", { book, keep: copy.id, drop: tx.id });
      let read = yield* s.call("get_receipt", { book, id: r.id });
      expect(read.payments.map((p) => p.transactionId)).toEqual([copy.id]);
      yield* s.call("delete_transactions", { book, ids: [copy.id] });
      read = yield* s.call("get_receipt", { book, id: r.id });
      expect(read.payments).toEqual([]);
      yield* s.call("undo", { book });
      read = yield* s.call("get_receipt", { book, id: r.id });
      expect(read.payments.map((p) => p.transactionId)).toEqual([copy.id]);
    }),
  );

  it.effect("follows payees through a merge and survives their deletion", () =>
    Effect.gen(function* followsPayeesThroughAMergeAnd() {
      const { receipt: r } = yield* receipt(100, { payee: "GROCER LTD" });
      const target = yield* s.call("create_payee", { book, name: "Grocer Inc" });
      yield* s.call("merge_payees", { book, target: target.id, merge: [present(r.payeeId)] });
      expect((yield* s.call("get_receipt", { book, id: r.id })).payee).toBe("Grocer Inc");
      yield* s.call("delete_payees", { book, ids: [target.id] });
      expect((yield* s.call("get_receipt", { book, id: r.id })).payeeId).toBeNull();
    }),
  );
});

describe("auto-match", () => {
  it.effect("links unique sure candidates and reports the ambiguous ones", () =>
    Effect.gen(function* linksUniqueSureCandidatesAndReports() {
      const { receipt: one } = yield* receipt(1234);
      const sure = yield* spendUnseen(1234, "2026-10-11");
      yield* spend(500, "2026-10-10");
      yield* spend(500, "2026-10-12");
      const { receipt: two } = yield* receipt(500);
      const { receipt: three } = yield* receipt(700);
      const { receipt: four } = yield* receipt(700, { date: "2026-10-09" });
      const shared = yield* spend(700, "2026-10-10");
      const { receipt: none } = yield* receipt(42);
      const result = yield* s.call("auto_match_receipts", { book });
      expect(result.linked).toEqual([{ receiptId: one.id, transactionId: sure.id, amount: 1234 }]);
      expect(new Set(result.ambiguous.map((each) => each.receiptId))).toEqual(
        new Set([two.id, three.id, four.id]),
      );
      expect(
        present(result.ambiguous.find((each) => each.receiptId === three.id)).transactionIds,
      ).toEqual([shared.id]);
      expect(result.unmatched).toEqual([none.id]);
      expect((yield* s.call("get_receipt", { book, id: one.id })).status.matched).toBe(true);
    }),
  );
});

const stamped = (time: string) =>
  s.call("create_transaction", {
    book,
    account: checking,
    date: "2026-10-12",
    amount: -900,
    payee: "Terminal 7",
    notes: `POS 1 K2 10.10. ${time}`,
  });

describe("what tells two payments of the same amount apart", () => {
  it.effect("is the time at the till, whatever the bank calls the store", () =>
    Effect.gen(function* isTheTimeAtTheTill() {
      const lunch = yield* stamped("12:31");
      yield* stamped("19:02");
      const { receipt: r } = yield* receipt(900, { time: "12:30" });
      expect(r.payments.map((p) => p.transactionId)).toEqual([lunch.id]);
    }),
  );

  it.effect("is a payee that paid for this store before", () =>
    Effect.gen(function* isAPayeeThatPaidForThis() {
      const first = yield* spend(700, "2026-10-01", "Zettle 4471");
      yield* receipt(700, { date: "2026-10-01", payments: [{ transactionId: first.id }] });
      yield* spend(900, "2026-10-10", "Someone");
      const again = yield* spend(900, "2026-10-10", "Zettle 4471");
      const { receipt: r } = yield* receipt(900);
      expect(r.payments.map((p) => p.transactionId)).toEqual([again.id]);
    }),
  );
});

describe("a receipt paid in cash or elsewhere", () => {
  it.effect("is finished without a payment, and is no longer matched", () =>
    Effect.gen(function* isFinishedWithoutAPaymentAnd() {
      const { receipt: r } = yield* receipt(1000, { paidOutside: "cash" });
      expect(r).toMatchObject({ paidOutside: "cash", status: { matched: true, applied: true } });
      expect(r.warnings).toEqual([]);
      yield* spend(1000, "2026-10-10");
      const asked = yield* s.call("auto_match_receipts", { book });
      expect(asked).toMatchObject({ linked: [], ambiguous: [], unmatched: [] });
    }),
  );

  it.effect("waits for a payment again when that is taken back, also by undo", () =>
    Effect.gen(function* waitsForAPaymentAgainWhen() {
      const { receipt: r } = yield* receipt(1000);
      yield* s.call("update_receipt", { book, id: r.id, paidOutside: "elsewhere" });
      yield* s.call("undo", { book });
      expect((yield* s.call("get_receipt", { book, id: r.id })).status.matched).toBe(false);
      yield* s.call("redo", { book });
      const back = yield* s.call("update_receipt", { book, id: r.id, paidOutside: null });
      expect(back).toMatchObject({ paidOutside: null, status: { matched: false } });
    }),
  );

  it.effect("is paid here after all once a transaction is linked to it", () =>
    Effect.gen(function* isPaidHereAfterAllOnce() {
      const { receipt: r } = yield* receipt(1000, { paidOutside: "cash" });
      const tx = yield* spend(1000, "2026-10-10");
      const linked = yield* s.call("link_receipt_payment", {
        book,
        receipt: r.id,
        transaction: tx.id,
      });
      expect(linked.paidOutside).toBeNull();
      const refused = yield* s.fails("update_receipt", { book, id: r.id, paidOutside: "cash" });
      expect(refused._tag).toBe("InvalidRequest");
    }),
  );
});

describe("applying a receipt", () => {
  const budgetSpent = Effect.fnUntraced(function* budgetSpent(category: string) {
    const view = yield* s.call("get_budget", { book, month: "2026-10" });
    return present(present(view.months[0]).categories.find((c) => c.id === category)).spent;
  });

  it.effect(
    "splits the transaction by budget category, exact to the bank's amount, as one undo step",
    () =>
      Effect.gen(function* splitsTheTransactionByBudgetCategory() {
        const tx = yield* spend(2345, "2026-10-11", "Grocer");
        const { receipt: r } = yield* receipt(2300, {
          lines: [
            { text: "Apples", lineTotal: 1000, budgetCategoryId: food },
            { text: "Soap", lineTotal: 700, budgetCategoryId: general },
            { text: "Bread", lineTotal: 333, budgetCategoryId: food },
            { text: "Battery", lineTotal: 100, budgetCategoryId: bills },
          ],
          adjustments: [{ kind: "tax", amount: 167 }],
          payments: [{ transactionId: tx.id }],
        });

        expect(r.status).toMatchObject({
          balanced: true,
          matched: true,
          categorized: true,
          applied: false,
        });
        const preview = yield* s.call("receipt_split_preview", { book, id: r.id });
        expect(preview).toMatchObject({
          amount: -2345,
          spread: true,
          remainder: null,
          applied: false,
        });
        expect(preview.splits.reduce((sum, split) => sum + split.amount, 0)).toBe(-2345);
        expect(preview.splits.map((split) => [split.category, split.amount])).toEqual([
          ["Food", -1465],
          ["General", -770],
          ["Bills", -110],
        ]);
        const result = yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
        expect(result.receipt.status.applied).toBe(true);
        expect(present(result.receipt.payments[0]).applied).toBe(true);
        expect(yield* budgetSpent(food)).toBe(-1465);
        expect(yield* budgetSpent(general)).toBe(-770);
        expect(present((yield* s.call("transactions_with_receipts", { book }))[0]).applied).toBe(
          true,
        );
        const again = yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
        const anyId: unknown = expect.any(String);
        expect(present(again.transactions[0]).postings).toEqual(
          present(result.transactions[0]).postings.map((p) => ({ ...p, id: anyId })),
        );
        yield* s.call("undo", { book });
        yield* s.call("undo", { book });
        expect(yield* budgetSpent(food)).toBe(0);
        expect((yield* s.call("get_receipt", { book, id: r.id })).status.applied).toBe(false);
      }),
  );

  it.effect("refuses when lines have no budget category, naming them", () =>
    Effect.gen(function* refusesWhenLinesHaveNoBudget() {
      const tx = yield* spend(500, "2026-10-10");
      const { receipt: r } = yield* receipt(500, {
        lines: [{ text: "Mystery", lineTotal: 500 }],
        payments: [{ transactionId: tx.id }],
      });
      const error = yield* s.fails("apply_receipt_to_transaction", { book, id: r.id });
      expect(error._tag).toBe("InvalidRequest");
      expect(error.message).toContain('"Mystery"');
    }),
  );

  it.effect("keeps money not on the receipt on the transaction's category", () =>
    Effect.gen(function* keepsMoneyNotOnTheReceipt() {
      const tx = yield* s.call("create_transaction", {
        book,
        account: checking,
        date: "2026-10-10",
        amount: -10_000,
        payee: "Grocer",
        category: general,
      });
      const { receipt: r } = yield* receipt(4000, { payments: [{ transactionId: tx.id }] });
      const result = yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
      expect(result.receipt.status.applied).toBe(true);
      const preview = yield* s.call("receipt_split_preview", { book, id: r.id });
      expect(preview.remainder).toEqual({ amount: -6000, categoryId: general });
      expect(yield* budgetSpent(general)).toBe(-6000);
      expect(yield* budgetSpent(food)).toBe(-4000);
      yield* s.call("update_receipt", {
        book,
        id: r.id,
        lines: [{ id: present(r.lines[0]).id, budgetCategoryId: bills }],
      });
      expect((yield* s.call("get_receipt", { book, id: r.id })).status.applied).toBe(false);
      yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
      expect(yield* budgetSpent(general)).toBe(-6000);
      expect(yield* budgetSpent(bills)).toBe(-4000);
    }),
  );

  it.effect("links a named transaction first and applies a refund", () =>
    Effect.gen(function* linksANamedTransactionFirstAnd() {
      const refund = yield* s.call("create_transaction", {
        book,
        account: checking,
        date: "2026-10-12",
        amount: 1500,
        payee: "Grocer",
      });
      const { receipt: r } = yield* receipt(-1500, {
        lines: [{ text: "Returned kettle", lineTotal: -1500, budgetCategoryId: general }],
      });
      const result = yield* s.call("apply_receipt_to_transaction", {
        book,
        id: r.id,
        transaction: refund.id,
      });
      expect(result.receipt.status).toMatchObject({ matched: true, applied: true });
      expect(yield* budgetSpent(general)).toBe(1500);
    }),
  );

  it.effect("splits one transaction that pays two receipts", () =>
    Effect.gen(function* splitsOneTransactionThatPaysTwo() {
      const tx = yield* spend(3000, "2026-10-10");
      yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      const { receipt: two } = yield* receipt(2000, {
        lines: [{ text: "Lamp", lineTotal: 2000, budgetCategoryId: general }],
        payments: [{ transactionId: tx.id }],
      });
      const preview = yield* s.call("receipt_split_preview", { book, id: two.id });
      expect(preview.splits.map((split) => [split.category, split.amount])).toEqual([
        ["Food", -1000],
        ["General", -2000],
      ]);
    }),
  );
});

describe("a receipt that claims more than its transaction", () => {
  const balances = Effect.fnUntraced(function* balances(id: string) {
    return (yield* s.call("get_transaction", { book, id })).postings.map(({ amount }) => amount);
  });

  it.effect("is refused after the transaction was corrected to less, and says why", () =>
    Effect.gen(function* isRefusedAfterTheTransactionWas() {
      const tx = yield* spend(10_000, "2026-10-10");
      const { receipt: r } = yield* receipt(10_000, { payments: [{ transactionId: tx.id }] });
      yield* s.call("update_transaction", { book, id: tx.id, account: checking, amount: -8000 });
      const before = yield* balances(tx.id);
      const problem = yield* s.fails("apply_receipt_to_transaction", { book, id: r.id });
      expect(problem.message).toContain("claim 100.00 of a transaction of 80.00");
      expect(yield* balances(tx.id)).toEqual(before);
      const read = yield* s.call("get_receipt", { book, id: r.id });
      expect(read.warnings.map(({ code }) => code)).toContain("overclaimed");
    }),
  );

  it.effect("is refused after two copies that each had a receipt were merged", () =>
    Effect.gen(function* isRefusedAfterTwoCopiesThat() {
      const one = yield* spend(1000, "2026-10-10");
      const two = yield* spend(1000, "2026-10-10");
      const { receipt: a } = yield* receipt(1000, { payments: [{ transactionId: one.id }] });
      const { receipt: b } = yield* receipt(1000, { payments: [{ transactionId: two.id }] });
      yield* s.call("merge_transactions", { book, keep: one.id, drop: two.id });
      expect(
        (yield* s.fails("apply_receipt_to_transaction", { book, id: a.id })).message,
      ).toContain("claim 20.00 of a transaction of 10.00");
      yield* s.call("unlink_receipt_payment", { book, receipt: b.id, transaction: one.id });
      expect(
        (yield* s.call("apply_receipt_to_transaction", { book, id: a.id })).receipt.status.applied,
        "one receipt fits",
      ).toBe(true);
    }),
  );

  it.effect("is refused when the transaction now goes the other way", () =>
    Effect.gen(function* isRefusedWhenTheTransactionNow() {
      const tx = yield* spend(1000, "2026-10-10");
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      yield* s.call("update_transaction", { book, id: tx.id, account: checking, amount: 5000 });
      expect((yield* s.fails("apply_receipt_to_transaction", { book, id: r.id }))._tag).toBe(
        "InvalidRequest",
      );
    }),
  );
});

describe("a reconciled transaction", () => {
  it.effect("stays reconciled, with its amount, when a receipt is applied to it", () =>
    Effect.gen(function* staysReconciledWithItsAmountWhen() {
      const tx = yield* spend(1000, "2026-10-10");
      yield* s.call("update_transaction", { book, id: tx.id, account: checking, cleared: true });
      yield* s.call("reconcile_account", { book, id: checking, balance: -1000 });
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
      const { postings } = yield* s.call("get_transaction", { book, id: tx.id });
      expect(postings.find(({ accountId }) => accountId === checking)).toMatchObject({
        amount: -1000,
        reconciled: true,
      });
      expect(postings.find(({ accountId }) => accountId === food)?.amount).toBe(1000);
    }),
  );
});

describe("apply_rules over an applied receipt", () => {
  it.effect("keeps the receipt's category and still does the rest of the rule", () =>
    Effect.gen(function* keepsTheReceiptSCategoryAnd() {
      const tx = yield* spend(1000, "2026-10-10");
      const { receipt: r } = yield* receipt(1000, { payments: [{ transactionId: tx.id }] });
      yield* s.call("apply_receipt_to_transaction", { book, id: r.id });
      yield* s.call("apply_rules", {
        book,
        ids: [tx.id],
        actions: [
          { op: "set", field: "category", value: bills },
          { op: "set", field: "notes", value: "weekly shop" },
        ],
      });
      const after = yield* s.call("get_transaction", { book, id: tx.id });
      expect(after.postings.map(({ accountId }) => accountId)).toContain(food);
      expect(after.notes).toBe("weekly shop");
      expect((yield* s.call("get_receipt", { book, id: r.id })).status.applied).toBe(true);
    }),
  );
});

describe("who linked a payment", () => {
  const DAY = "2026-10-10";

  it.effect("is reeve for a sure match, whichever of the two came first", () =>
    Effect.gen(function* isReeve() {
      const { receipt: waiting } = yield* receipt(1000);
      yield* spend(1000, DAY);
      expect(yield* linkersOf(waiting.id)).toEqual(["reeve"]);
      yield* spend(2000, DAY);
      const { receipt: late } = yield* receipt(2000);
      expect(late.payments).toMatchObject([{ linkedBy: "reeve" }]);
    }),
  );

  it.effect("is reeve for what a person asked it to match, since reeve picked the pair", () =>
    Effect.gen(function* isReeveWhenAsked() {
      const { receipt: waiting } = yield* receipt(1000);
      yield* spendUnseen(1000, DAY);
      expect(yield* linkersOf(waiting.id)).toEqual([]);
      expect((yield* s.call("auto_match_receipts", { book })).linked).toHaveLength(1);
      expect(yield* linkersOf(waiting.id)).toEqual(["reeve"]);
      yield* s.call("undo", { book });
      expect(yield* linkersOf(waiting.id)).toEqual([]);
      yield* s.call("redo", { book });
      expect(yield* linkersOf(waiting.id)).toEqual(["reeve"]);
    }),
  );

  it.effect("is the person who links it, names it on a new receipt, or applies it", () =>
    Effect.gen(function* isThePerson() {
      const tx = yield* spend(6000, DAY);
      const transaction = tx.id;
      const { receipt: linked } = yield* receipt(1000);
      yield* s.call("link_receipt_payment", { book, receipt: linked.id, transaction });
      const { receipt: named } = yield* receipt(1500, {
        payments: [{ transactionId: transaction }],
      });
      const { receipt: applied } = yield* receipt(2500);
      yield* s.call("apply_receipt_to_transaction", { book, id: applied.id, transaction });
      for (const { id } of [linked, named, applied]) {
        expect(yield* linkersOf(id)).toEqual(["person"]);
      }
    }),
  );

  it.effect("becomes the person who confirms it, and undo gives it back to reeve", () =>
    Effect.gen(function* becomesThePerson() {
      const { receipt: waiting } = yield* receipt(1000);
      const { id: transaction } = yield* spend(1000, DAY);
      const confirm = { book, receipt: waiting.id, transaction, amount: 1000 };
      const confirmed = yield* s.call("link_receipt_payment", confirm);
      expect(confirmed.payments).toMatchObject([{ amount: 1000, linkedBy: "person" }]);
      yield* s.call("undo", { book });
      expect(yield* linkersOf(waiting.id)).toEqual(["reeve"]);
      yield* s.call("redo", { book });
      expect(yield* linkersOf(waiting.id)).toEqual(["person"]);
    }),
  );

  it.effect("can be confirmed when the transaction no longer covers the payment", () =>
    Effect.gen(function* confirmsWhatNoLongerFits() {
      const { receipt: waiting } = yield* receipt(1000);
      const { id: transaction } = yield* spend(1000, DAY);
      yield* s.call("update_transaction", {
        book,
        id: transaction,
        account: checking,
        amount: -950,
      });
      const pair = { book, receipt: waiting.id, transaction };
      const confirmed = yield* s.call("link_receipt_payment", { ...pair, amount: 1000 });
      expect(confirmed.payments).toMatchObject([{ amount: 1000, linkedBy: "person" }]);
      const problem = yield* s.fails("link_receipt_payment", { ...pair, amount: 990 });
      expect(problem.message).toContain("no other receipt claims");
    }),
  );

  it.effect("comes back with an unlink that is undone", () =>
    Effect.gen(function* comesBack() {
      const { receipt: waiting } = yield* receipt(1000);
      const { id: transaction } = yield* spend(1000, DAY);
      yield* s.call("unlink_receipt_payment", { book, receipt: waiting.id, transaction });
      yield* s.call("undo", { book });
      expect(yield* linkersOf(waiting.id)).toEqual(["reeve"]);
    }),
  );

  it.effect("stays when the transaction is merged, and is the person when one of two was", () =>
    Effect.gen(function* staysThroughAMerge() {
      const { receipt: waiting } = yield* receipt(1000);
      const { id: first } = yield* spend(1000, DAY);
      const { id: second } = yield* spend(1000, DAY, "Somebody else");
      yield* s.call("merge_transactions", { book, keep: second, drop: first });
      expect((yield* s.call("get_receipt", { book, id: waiting.id })).payments).toMatchObject([
        { transactionId: second, linkedBy: "reeve" },
      ]);
      const { id: third } = yield* spend(1000, DAY, "Somebody else");
      yield* s.call("update_receipt", { book, id: waiting.id, total: 2000 });
      yield* s.call("link_receipt_payment", { book, receipt: waiting.id, transaction: third });
      expect(yield* linkersOf(waiting.id)).toEqual(["reeve", "person"]);
      yield* s.call("merge_transactions", { book, keep: second, drop: third });
      expect(yield* linkersOf(waiting.id)).toEqual(["person"]);
    }),
  );
});
