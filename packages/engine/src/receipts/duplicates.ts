import { SIMILAR_PAYEE, storeSimilarity } from "@reeve/contract/receipts";
import { sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import { inList } from "../ledger/sql.ts";

const isSameDayAndTotal = sql`other.id <> own.id AND other.date = own.date AND other.total = own.total`;

const sharedPayments = sql`SELECT mine.transaction_id FROM receipt_payments mine
  JOIN receipt_payments theirs ON theirs.transaction_id = mine.transaction_id
  WHERE mine.receipt_id = own.id AND theirs.receipt_id = other.id`;

const outflow = sql`(SELECT -sum(p.amount) FROM postings p JOIN accounts a ON a.id = p.account_id
  WHERE p.transaction_id = shared.transaction_id AND a.type IN ('asset', 'liability'))`;

const overclaimedPayments = sql`SELECT 1 FROM (${sharedPayments}) shared
  WHERE (SELECT sum(amount) FROM receipt_payments WHERE transaction_id = shared.transaction_id)
    NOT BETWEEN min(0, ${outflow}) AND max(0, ${outflow})`;

const areBothPaidInFull = sql`(
  (SELECT sum(amount) FROM receipt_payments WHERE receipt_id = own.id) = own.total
  AND (SELECT sum(amount) FROM receipt_payments WHERE receipt_id = other.id) = other.total
  AND NOT EXISTS (${overclaimedPayments}))`;

const isLinkedByMoreThanReeve = sql`EXISTS (SELECT 1 FROM receipt_payments
  WHERE receipt_id IN (own.id, other.id) AND linked_by IS NOT 'reeve')`;

const arePaidApart = sql`(
  ${isLinkedByMoreThanReeve}
  AND EXISTS (SELECT 1 FROM receipt_payments WHERE receipt_id = own.id)
  AND EXISTS (SELECT 1 FROM receipt_payments WHERE receipt_id = other.id)
  AND (NOT EXISTS (${sharedPayments}) OR ${areBothPaidInFull}))`;

interface Pair {
  readonly own: string;
  readonly other: string;
  readonly mayShareStore: number;
  readonly payee: string | null;
  readonly printed: string | null;
  readonly otherPayee: string | null;
  readonly otherPrinted: string | null;
}

const mayBeOneStore = (pair: Pair): boolean =>
  pair.mayShareStore === 1 ||
  [pair.payee, pair.printed].some((name) =>
    [pair.otherPayee, pair.otherPrinted].some(
      (other) => storeSimilarity(name ?? "", other ?? "") >= SIMILAR_PAYEE,
    ),
  );

export type Duplicates = ReadonlyMap<string, readonly string[]>;

export const possibleDuplicates = (book: Book, receiptIds: readonly string[]): Duplicates => {
  if (receiptIds.length === 0) {
    return new Map();
  }
  const pairs = book.db
    .all<Pair>(
      sql`SELECT own.id AS own, other.id AS other,
         coalesce(own.payee_id = other.payee_id, 1) AS mayShareStore,
         own_payee.name AS payee, own.printed_store AS printed,
         other_payee.name AS otherPayee, other.printed_store AS otherPrinted
       FROM receipts own JOIN receipts other ON ${isSameDayAndTotal}
       LEFT JOIN payees own_payee ON own_payee.id = own.payee_id
       LEFT JOIN payees other_payee ON other_payee.id = other.payee_id
       WHERE own.id IN (${inList(receiptIds)}) AND own.total <> 0 AND NOT ${arePaidApart}
       ORDER BY other.created_at, other.rowid`,
    )
    .filter(mayBeOneStore);
  return new Map(
    [...Map.groupBy(pairs, (pair) => pair.own)].map(([own, each]) => [
      own,
      each.map((pair) => pair.other),
    ]),
  );
};

export interface Lookalike {
  readonly id: string;
  readonly store: string | null;
  readonly date: number;
  readonly total: number;
}

export const lookalikeWithUpload = (
  book: Book,
  receiptId: string,
  uploadSha256: string,
): Lookalike | undefined =>
  book.db.get<Lookalike>(
    sql`SELECT other.id, coalesce(other_payee.name, other.printed_store) AS store,
         other.date, other.total
       FROM receipts own
       JOIN receipts other ON ${isSameDayAndTotal}
       JOIN receipt_photos photo ON photo.receipt_id = other.id
       LEFT JOIN payees other_payee ON other_payee.id = other.payee_id
       WHERE own.id = ${receiptId} AND photo.upload_sha256 = ${uploadSha256}
         AND NOT ${arePaidApart}
       ORDER BY other.created_at, other.rowid LIMIT 1`,
  );
