import { addDays, daysBetween, dayToInt, intToDay } from "@reeve/contract/rules";
import {
  closestInTime,
  MATCH_WINDOW,
  normalizeText,
  purchaseStamp,
  scoreMatch,
  SIMILAR_PAYEE,
} from "@reeve/contract/receipts";
import type { LinkedBy } from "@reeve/contract/receipts";
import { and, desc, eq, gte, isNull, lte, ne, sql } from "drizzle-orm";
import { invalid, newId } from "../book.ts";
import type { Book } from "../book.ts";
import { getTransaction } from "../ledger/transactions.ts";
import { loadContext } from "./context.ts";
import { possibleDuplicates } from "./duplicates.ts";
import { claimsOn, ledgerTransactions } from "./ledger.ts";
import type { LedgerTransaction } from "./ledger.ts";
import * as r from "./schema.ts";
import { isApplied, splitLines } from "./split.ts";
import type { MatchCandidate } from "./types.ts";
import { takePayeeOf } from "./store.ts";
import { receiptRow } from "./view.ts";
import type { ReceiptRow } from "./view.ts";
import { defined } from "../defined.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

const paidByReceipt = (book: Book, receiptId: string) =>
  book.db.select().from(r.receiptPayments).where(eq(r.receiptPayments.receiptId, receiptId)).all();

const payeeName = (book: Book, id: string | null) =>
  id === null
    ? null
    : (book.db.get<{ name: string }>(sql`SELECT name FROM payees WHERE id = ${id}`)?.name ?? null);

const windowTransactions = (book: Book, date: string): LedgerTransaction[] => {
  const ids = book.db
    .all<{ id: string }>(
      sql`SELECT DISTINCT t.id FROM transactions t
         JOIN postings p ON p.transaction_id = t.id JOIN accounts a ON a.id = p.account_id
         WHERE a.type IN ('asset', 'liability') AND t.date
           BETWEEN ${dayToInt(addDays(date, -MATCH_WINDOW.before))}
           AND ${dayToInt(addDays(date, MATCH_WINDOW.after))}`,
    )
    .map((row) => row.id);
  return [...ledgerTransactions(book, ids).values()].filter((each) => each.side !== null);
};

const isRefusalOf = (receipt: string, transaction: string) =>
  and(eq(r.receiptRefusals.receiptId, receipt), eq(r.receiptRefusals.transactionId, transaction));

const refusedBy = (book: Book, receipt: string): ReadonlySet<string> =>
  new Set(
    book.db
      .select({ id: r.receiptRefusals.transactionId })
      .from(r.receiptRefusals)
      .where(eq(r.receiptRefusals.receiptId, receipt))
      .all()
      .map(({ id }) => id),
  );

const payeesThatPaid = (
  book: Book,
  { id, payeeId, printedStore }: ReceiptRow,
): ReadonlySet<string> =>
  new Set(
    book.db
      .all<{ payee: string; store: string | null; printed: string | null }>(
        sql`SELECT DISTINCT t.payee_id AS payee, r.payee_id AS store, r.printed_store AS printed
           FROM receipt_payments rp JOIN receipts r ON r.id = rp.receipt_id
           JOIN transactions t ON t.id = rp.transaction_id
           WHERE r.id <> ${id} AND t.payee_id IS NOT NULL`,
      )
      .filter(
        ({ printed, store }) =>
          (store !== null && store === payeeId) ||
          (printed !== null &&
            printedStore !== null &&
            normalizeText(printed) === normalizeText(printedStore)),
      )
      .map(({ payee }) => payee),
  );

interface Candidate {
  readonly match: MatchCandidate;
  readonly minutes: number | null;
  readonly isLikely: boolean;
  readonly isWanted: boolean;
}

const given = (names: readonly (string | null)[]) => names.filter((name) => name !== null);

const candidatesFor = (book: Book, receipt: ReceiptRow): Candidate[] => {
  const payments = paidByReceipt(book, receipt.id);
  const linked = new Set(payments.map((payment) => payment.transactionId));
  const needed = receipt.total - payments.reduce((total, payment) => total + payment.amount, 0);
  if (needed === 0) {
    return [];
  }
  const transactions = windowTransactions(book, intToDay(receipt.date)).filter(
    (each) => !linked.has(each.id),
  );
  const claims = claimsOn(
    book,
    transactions.map((each) => each.id),
  );
  const refused = refusedBy(book, receipt.id);
  const mayBeDuplicate = possibleDuplicates(book, [receipt.id]).has(receipt.id);
  const receiptSide = {
    amount: needed,
    date: intToDay(receipt.date),
    time: receipt.time,
    payeeId: receipt.payeeId,
    payeeNames: given([payeeName(book, receipt.payeeId), receipt.printedStore]),
  };
  const paidBefore = payeesThatPaid(book, receipt);
  const scored = transactions
    .flatMap((transaction): Candidate[] => {
      const side = defined(transaction.side);
      const claimed = claims
        .filter((claim) => claim.transactionId === transaction.id)
        .reduce((total, claim) => total + claim.amount, 0);
      const days = daysBetween(intToDay(receipt.date), transaction.date);
      const match = scoreMatch(receiptSide, {
        amount: -side.amount,
        claimed,
        days,
        stamp: purchaseStamp(transaction.notes, transaction.date),
        payeeId: transaction.payeeId,
        payeeNames: given([transaction.payee, transaction.importedPayee]),
        paidStoreBefore: transaction.payeeId !== null && paidBefore.has(transaction.payeeId),
      });
      if (match === null) {
        return [];
      }
      const isRefused = refused.has(transaction.id);
      const isWanted = match.sure && !isRefused;
      return [
        {
          minutes: match.minutes,
          isLikely:
            !isRefused && (match.sure || (match.dayPossible && match.payee >= SIMILAR_PAYEE)),
          isWanted,
          match: {
            transactionId: transaction.id,
            date: transaction.date,
            accountId: side.accountId,
            account: side.account,
            payeeId: transaction.payeeId,
            payee: transaction.payee,
            amount: side.amount,
            claimed,
            days,
            score: match.score,
            amountMatch: match.amount,
            sure: isWanted && !mayBeDuplicate,
            refused: isRefused,
            reasons: [
              ...match.reasons,
              ...(isRefused ? ["ruled out by hand"] : []),
              ...(isWanted && mayBeDuplicate ? ["the receipt may be a duplicate"] : []),
            ],
          },
        },
      ];
    })
    .toSorted(
      ({ match: a }, { match: b }) => b.score - a.score || Math.abs(a.days) - Math.abs(b.days),
    );
  const closest = new Set(closestInTime(scored.filter(({ isWanted }) => isWanted)));
  return scored.map((candidate) =>
    !candidate.isWanted || closest.has(candidate)
      ? candidate
      : { ...candidate, isWanted: false, match: { ...candidate.match, sure: false } },
  );
};

export const likelyPaid = (book: Book, receipts: readonly string[]): ReadonlySet<string> =>
  new Set(
    receipts.filter((id) =>
      candidatesFor(book, receiptRow(book, id)).some(({ isLikely }) => isLikely),
    ),
  );

export const suggestMatches = (book: Book, id: string, limit = 10) =>
  candidatesFor(book, receiptRow(book, id))
    .slice(0, limit)
    .map(({ match }) => match);

export const linkPayment = (
  book: Book,
  input: BookInput<"link_receipt_payment">,
  linkedBy: LinkedBy,
) => {
  const { db } = book;
  const receipt = receiptRow(book, input.receipt);
  getTransaction(db, input.transaction);
  const existing = db
    .select()
    .from(r.receiptPayments)
    .where(
      and(
        eq(r.receiptPayments.receiptId, receipt.id),
        eq(r.receiptPayments.transactionId, input.transaction),
      ),
    )
    .get();
  if (existing !== undefined && existing.amount === input.amount) {
    changeRow(db, r.receiptPayments, existing.id, { linkedBy });
    return;
  }
  const transaction = defined(ledgerTransactions(book, [input.transaction]).get(input.transaction));
  const side = transaction.side ?? invalid("A transfer between two accounts cannot pay a receipt");
  const outflow = -side.amount;
  if (receipt.total !== 0 && Math.sign(outflow) !== Math.sign(receipt.total)) {
    invalid(
      outflow < 0
        ? "The transaction is money coming in: it can pay only a refund (a negative total)"
        : "The transaction is money going out: it cannot pay a refund",
    );
  }
  const claims = claimsOn(book, [transaction.id]);
  const free =
    outflow -
    claims
      .filter((claim) => claim.receiptId !== receipt.id)
      .reduce((total, claim) => total + claim.amount, 0);

  const left =
    receipt.total -
    paidByReceipt(book, receipt.id)
      .filter((payment) => payment.transactionId !== transaction.id)
      .reduce((total, payment) => total + payment.amount, 0);
  if (input.amount === undefined && Math.sign(left) !== Math.sign(free)) {
    invalid("Nothing is left to pay on this receipt");
  }
  const amount = input.amount ?? (Math.abs(left) <= Math.abs(free) ? left : free);
  if (!Number.isSafeInteger(amount) || amount === 0) {
    invalid("Nothing is left to pay with it");
  }
  if (Math.sign(amount) !== Math.sign(outflow)) {
    invalid("A payment goes the way its transaction does: positive for money going out");
  }
  if (Math.abs(amount) > Math.abs(free)) {
    invalid(`The transaction has only ${free} left that no other receipt claims`);
  }
  if (existing === undefined) {
    db.insert(r.receiptPayments)
      .values({
        id: newId(),
        receiptId: receipt.id,
        transactionId: transaction.id,
        amount,
        linkedBy,
        createdAt: nowMillis(),
      })
      .run();
    if (receipt.autoAppliedSplit !== null || receipt.paidOutside !== null) {
      changeRow(db, r.receipts, receipt.id, { autoAppliedSplit: null, paidOutside: null });
    }
    takePayeeOf(book, receipt, transaction);
  } else {
    changeRow(db, r.receiptPayments, existing.id, { amount, linkedBy });
  }
  db.delete(r.receiptRefusals).where(isRefusalOf(receipt.id, transaction.id)).run();
};

export const unlinkPayment = (book: Book, input: BookInput<"unlink_receipt_payment">) => {
  receiptRow(book, input.receipt);
  const transaction = getTransaction(book.db, input.transaction);
  book.db
    .delete(r.receiptPayments)
    .where(
      and(
        eq(r.receiptPayments.receiptId, input.receipt),
        eq(r.receiptPayments.transactionId, transaction.id),
      ),
    )
    .run();
  book.db
    .insert(r.receiptRefusals)
    .values({ receiptId: input.receipt, transactionId: transaction.id })
    .onConflictDoNothing()
    .run();
};

interface DateRange {
  readonly from?: string;
  readonly to?: string;
}

export const waitingReceipts = (book: Book, { from, to }: DateRange = {}): ReceiptRow[] =>
  book.db
    .select()
    .from(r.receipts)
    .where(
      and(
        ne(r.receipts.total, 0),
        isNull(r.receipts.paidOutside),
        sql`NOT EXISTS (SELECT 1 FROM receipt_payments rp WHERE rp.receipt_id = ${r.receipts.id})`,
        from === undefined ? undefined : gte(r.receipts.date, dayToInt(from)),
        to === undefined ? undefined : lte(r.receipts.date, dayToInt(to)),
      ),
    )
    .orderBy(desc(r.receipts.date), desc(r.receipts.createdAt), sql`rowid DESC`)
    .all();

export const sureMatches = (book: Book, waiting: readonly ReceiptRow[]) => {
  const found = new Map<string, readonly MatchCandidate[]>();
  const wantedBy = (receipt: ReceiptRow): readonly MatchCandidate[] => {
    const known = found.get(receipt.id);
    if (known !== undefined) {
      return known;
    }
    const wanted = candidatesFor(book, receipt).flatMap(({ isWanted, match }) =>
      isWanted ? [match] : [],
    );
    found.set(receipt.id, wanted);
    return wanted;
  };
  const matchesOf = (receipt: ReceiptRow): readonly string[] =>
    wantedBy(receipt).map(({ transactionId }) => transactionId);
  const onlyMatch = (receipt: ReceiptRow): string | null => {
    const [match, ...others] = wantedBy(receipt);
    if (match?.sure !== true || others.length > 0) {
      return null;
    }
    const only = match.transactionId;
    const isWantedByAnother = waiting.some(
      (each) =>
        each.id !== receipt.id && each.total === receipt.total && matchesOf(each).includes(only),
    );
    return isWantedByAnother ? null : only;
  };
  return { matchesOf, onlyMatch };
};

export const autoMatch = (book: Book, range: DateRange) => {
  const { matchesOf, onlyMatch } = sureMatches(book, waitingReceipts(book));
  const proposals = waitingReceipts(book, range).map((receipt) => ({
    receipt,
    sure: matchesOf(receipt),
    only: onlyMatch(receipt),
  }));
  const linked: { receiptId: string; transactionId: string; amount: number }[] = [];
  const ambiguous: { receiptId: string; transactionIds: readonly string[] }[] = [];
  const unmatched: string[] = [];
  for (const { receipt, sure, only } of proposals) {
    if (only !== null) {
      linkPayment(book, { receipt: receipt.id, transaction: only, amount: receipt.total }, "reeve");
      linked.push({ receiptId: receipt.id, transactionId: only, amount: receipt.total });
    } else if (sure.length === 0) {
      unmatched.push(receipt.id);
    } else {
      ambiguous.push({ receiptId: receipt.id, transactionIds: sure });
    }
  }
  return { linked, ambiguous, unmatched };
};

export const transactionsWithReceipts = (
  book: Book,
  input: BookInput<"transactions_with_receipts">,
) => {
  const where = [sql`1 = 1`];
  if (input.account !== undefined) {
    where.push(
      sql`EXISTS (SELECT 1 FROM postings p WHERE p.transaction_id = t.id AND p.account_id = ${input.account})`,
    );
  }
  if (input.from !== undefined) {
    where.push(sql`t.date >= ${dayToInt(input.from)}`);
  }
  if (input.to !== undefined) {
    where.push(sql`t.date <= ${dayToInt(input.to)}`);
  }
  const rows = book.db.all<{ transaction_id: string; receipt_id: string }>(
    sql`SELECT rp.transaction_id, rp.receipt_id FROM receipt_payments rp
       JOIN transactions t ON t.id = rp.transaction_id
       WHERE ${sql.join(where, sql` AND `)} ORDER BY t.date DESC, rp.created_at, rp.rowid`,
  );
  const ids = [...new Set(rows.map((row) => row.transaction_id))];
  const transactions = ledgerTransactions(book, ids);
  const claims = claimsOn(book, ids);
  const lines = splitLines(
    book,
    loadContext(book),
    claims.map((claim) => claim.receiptId),
  );

  return ids.map((id) => {
    const transaction = transactions.get(id);
    return {
      transactionId: id,
      receiptIds: rows.filter((row) => row.transaction_id === id).map((row) => row.receipt_id),
      applied: transaction !== undefined && isApplied(transaction, claims, lines),
    };
  });
};

const linkedByEither = (one: LinkedBy | null, other: LinkedBy | null): LinkedBy | null => {
  if (one === "person" || other === "person") {
    return "person";
  }
  return one === other ? one : null;
};

export const movePayments = (book: Book, from: string, to: string) => {
  const { db } = book;
  for (const payment of db
    .select()
    .from(r.receiptPayments)
    .where(eq(r.receiptPayments.transactionId, from))
    .all()) {
    const existing = db
      .select()
      .from(r.receiptPayments)
      .where(
        and(
          eq(r.receiptPayments.receiptId, payment.receiptId),
          eq(r.receiptPayments.transactionId, to),
        ),
      )
      .get();

    if (existing === undefined) {
      changeRow(db, r.receiptPayments, payment.id, { transactionId: to });
    } else {
      changeRow(db, r.receiptPayments, existing.id, {
        amount: existing.amount + payment.amount,
        linkedBy: linkedByEither(existing.linkedBy, payment.linkedBy),
      });
      db.delete(r.receiptPayments).where(eq(r.receiptPayments.id, payment.id)).run();
    }
  }
  db.run(
    sql`UPDATE OR IGNORE receipt_refusals SET transaction_id = ${to} WHERE transaction_id = ${from}`,
  );
  db.run(
    sql`DELETE FROM receipt_refusals WHERE transaction_id = ${to} AND receipt_id IN
         (SELECT receipt_id FROM receipt_payments WHERE transaction_id = ${to})`,
  );
};
