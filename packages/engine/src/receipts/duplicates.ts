import { sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import { inList } from "../ledger/sql.ts";

const isSameDayAndTotal = sql`other.id <> own.id AND other.date = own.date AND other.total = own.total`;

const isSameStoreOrUnknown = sql`(other.payee_id = own.payee_id OR other.payee_id IS NULL OR own.payee_id IS NULL)`;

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

const arePaidApart = sql`(
  EXISTS (SELECT 1 FROM receipt_payments WHERE receipt_id = own.id)
  AND EXISTS (SELECT 1 FROM receipt_payments WHERE receipt_id = other.id)
  AND (NOT EXISTS (${sharedPayments}) OR ${areBothPaidInFull}))`;

export type Duplicates = ReadonlyMap<string, readonly string[]>;

export const possibleDuplicates = (book: Book, receiptIds: readonly string[]): Duplicates => {
  if (receiptIds.length === 0) {
    return new Map();
  }
  const pairs = book.db.all<{ own: string; other: string }>(
    sql`SELECT own.id AS own, other.id AS other FROM receipts own
       JOIN receipts other ON ${isSameDayAndTotal} AND ${isSameStoreOrUnknown}
       WHERE own.id IN (${inList(receiptIds)}) AND own.total <> 0 AND NOT ${arePaidApart}
       ORDER BY other.created_at, other.rowid`,
  );
  return new Map(
    [...Map.groupBy(pairs, (pair) => pair.own)].map(([own, each]) => [
      own,
      each.map((pair) => pair.other),
    ]),
  );
};

export const lookalikeWithUpload = (
  book: Book,
  receiptId: string,
  uploadSha256: string,
): string | undefined =>
  book.db.get<{ id: string }>(
    sql`SELECT other.id FROM receipts own
       JOIN receipts other ON ${isSameDayAndTotal}
       JOIN receipt_photos photo ON photo.receipt_id = other.id
       WHERE own.id = ${receiptId} AND photo.upload_sha256 = ${uploadSha256}
         AND NOT ${arePaidApart}
       ORDER BY other.created_at, other.rowid LIMIT 1`,
  )?.id;
