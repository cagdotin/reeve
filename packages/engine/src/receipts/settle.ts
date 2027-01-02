import { InvalidRequest } from "@reeve/contract";
import { inArray, sql } from "drizzle-orm";
import { Schema } from "effect";
import { readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { attempt } from "../db/open.ts";
import { defined } from "../defined.ts";
import { inList } from "../ledger/sql.ts";
import { autoApply } from "./apply.ts";
import { ledgerTransactions } from "./ledger.ts";
import { linkPayment, sureMatches, waitingReceipts } from "./matching.ts";
import * as r from "./schema.ts";
import { summaries } from "./view.ts";

interface Arrived {
  readonly receipts?: readonly string[];
  readonly transactions?: readonly string[];
  readonly paid?: readonly string[];
  readonly retryWaiting?: boolean;
}

interface Unapplied {
  readonly transactionId: string;
  readonly isReplaceable: boolean;
}

const isRefusal = Schema.is(InvalidRequest);

const attempted = <A>(book: Book, work: string, run: () => A): A | undefined =>
  attempt(book.client, run, (cause) => {
    if (!isRefusal(cause)) {
      book.report(`could not ${work}`, cause);
    }
  });

const unclaimedAmounts = (book: Book, transactions: readonly string[]): ReadonlySet<number> =>
  new Set(
    book.db
      .all<{ amount: number }>(
        sql`SELECT -p.amount - coalesce((SELECT sum(rp.amount) FROM receipt_payments rp
             WHERE rp.transaction_id = p.transaction_id), 0) AS amount
           FROM postings p JOIN accounts a ON a.id = p.account_id
           WHERE a.type IN ('asset', 'liability') AND p.transaction_id IN
             (SELECT value FROM json_each(${JSON.stringify(transactions)}))`,
      )
      .map((row) => row.amount),
  );

const linkSure = (
  book: Book,
  { receipts = [], retryWaiting = false, transactions = [] }: Arrived,
): string[] => {
  if (!retryWaiting && receipts.length === 0 && transactions.length === 0) {
    return [];
  }
  const waiting = waitingReceipts(book);
  if (waiting.length === 0) {
    return [];
  }
  const amounts = unclaimedAmounts(book, transactions);
  const isArrived = new Set([...receipts, ...transactions]);
  const { onlyMatch } = sureMatches(book, waiting);
  const links = waiting
    .filter((receipt) => retryWaiting || isArrived.has(receipt.id) || amounts.has(receipt.total))
    .flatMap((receipt) => {
      const transaction = onlyMatch(receipt);
      return transaction !== null &&
        (retryWaiting || isArrived.has(receipt.id) || isArrived.has(transaction))
        ? [{ receipt: receipt.id, transaction, amount: receipt.total }]
        : [];
    });
  return links.flatMap(
    (link) =>
      attempted(book, `link the receipt ${link.receipt}`, () => {
        linkPayment(book, link, "reeve");
        return link.receipt;
      }) ?? [],
  );
};

const soleClaims = (book: Book, receipts: readonly string[] | "all"): Map<string, string> => {
  if (receipts !== "all" && receipts.length === 0) {
    return new Map();
  }
  const rows = book.db.all<{ receipt_id: string; transaction_id: string }>(
    sql`SELECT rp.receipt_id, rp.transaction_id FROM receipt_payments rp
       WHERE (SELECT count(*) FROM receipt_payments o WHERE o.receipt_id = rp.receipt_id) = 1
         AND (SELECT count(*) FROM receipt_payments o WHERE o.transaction_id = rp.transaction_id) = 1
         ${receipts === "all" ? sql`` : sql`AND rp.receipt_id IN (${inList(receipts)})`}`,
  );
  return new Map(rows.map((row) => [row.receipt_id, row.transaction_id]));
};

const readyButUnapplied = (
  book: Book,
  receipts: readonly string[] | "all",
): ReadonlyMap<string, Unapplied> => {
  const claims = soleClaims(book, receipts);
  if (claims.size === 0) {
    return new Map();
  }
  const rows = book.db
    .select()
    .from(r.receipts)
    .where(inArray(r.receipts.id, [...claims.keys()]))
    .all();
  const transactions = ledgerTransactions(book, [...claims.values()]);
  const written = new Map(rows.map((row) => [row.id, row.autoAppliedSplit]));
  return new Map(
    summaries(book, rows).flatMap(({ id, status }) => {
      const transactionId = defined(claims.get(id));
      const { currentCategory, split } = defined(transactions.get(transactionId));
      const isOwnSplit = split === written.get(id);
      const isReady = status.balanced && status.matched && status.categorized;
      const isUntouched = written.get(id) === null && currentCategory !== undefined;
      return isReady && !(status.applied && isOwnSplit)
        ? [[id, { transactionId, isReplaceable: isOwnSplit || isUntouched }] as const]
        : [];
    }),
  );
};

const applyReady = (
  book: Book,
  receipts: readonly string[] | "all",
  leftToPerson: ReadonlyMap<string, Unapplied> = new Map(),
) => {
  for (const [id, { transactionId, isReplaceable }] of readyButUnapplied(book, receipts)) {
    if (isReplaceable && !leftToPerson.has(id)) {
      attempted(book, `apply the receipt ${id}`, () => {
        autoApply(book, id, transactionId);
      });
    }
  }
};

const isApplying = (book: Book) => readSettings(book.db).autoApplyReceipts;

export const settle = (book: Book, arrived: Arrived) => {
  attempted(book, "settle its receipts", () => {
    const ready = [...(arrived.paid ?? []), ...linkSure(book, arrived)];
    if (ready.length > 0 && isApplying(book)) {
      applyReady(book, ready);
    }
  });
};

export const settling = <A>(book: Book, receipts: readonly string[] | "all", write: () => A): A => {
  const leftToPerson = attempted(book, "look at its receipts", () =>
    isApplying(book) ? readyButUnapplied(book, receipts) : undefined,
  );
  const result = write();
  if (leftToPerson !== undefined) {
    attempted(book, "settle its receipts", () => {
      applyReady(book, receipts, leftToPerson);
    });
  }
  return result;
};
