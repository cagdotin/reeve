import { normalizeText, SIMILAR_PAYEE, storeSimilarity } from "@reeve/contract/receipts";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import { changeRow } from "../db/change.ts";
import type { Db } from "../db/open.ts";
import { defined } from "../defined.ts";
import { areKeptApart } from "../ledger/payee-likeness.ts";
import { getPayee, isPayeeUsed, mergePayees, payeeIdFor, payeeNamed } from "../ledger/payees.ts";
import type { BookInput } from "../handler.ts";
import { blankToNull, givenText } from "../ledger/text.ts";
import { copyStoreAliases, moveStoreAliases } from "./aliases.ts";
import type { LedgerTransaction } from "./ledger.ts";
import * as r from "./schema.ts";
import type { ReceiptRow } from "./view.ts";

const isSameName = (a: string, b: string) => normalizeText(a) === normalizeText(b);

const rememberedStore = (db: Db, printed: string, corrected?: ReceiptRow): string | null =>
  db
    .select({
      id: r.receipts.id,
      payeeId: r.receipts.payeeId,
      printedStore: r.receipts.printedStore,
    })
    .from(r.receipts)
    .where(and(isNotNull(r.receipts.payeeId), isNotNull(r.receipts.printedStore)))
    .orderBy(desc(r.receipts.createdAt), sql`rowid DESC`)
    .all()
    .find(
      (each) =>
        isSameName(defined(each.printedStore), printed) &&
        (corrected === undefined ||
          (each.id !== corrected.id && each.payeeId !== corrected.payeeId)),
    )?.payeeId ?? null;

type StoreInput = Pick<BookInput<"create_receipt">, "payee" | "payeeId" | "printedStore">;

export const storeOf = (db: Db, { payee, payeeId = null, printedStore }: StoreInput) => {
  const name = blankToNull(payee);
  const printed = printedStore === undefined ? name : blankToNull(printedStore);
  if (payeeId !== null) {
    getPayee(db, payeeId);
    return { payeeId, printedStore: printed };
  }
  const remembered = name === null || printedStore !== undefined ? null : rememberedStore(db, name);
  return { payeeId: remembered ?? payeeIdFor(db, name), printedStore: printed };
};

const correctedPayee = (
  db: Db,
  name: string | null | undefined,
  payeeId: string | null | undefined,
  receipt: ReceiptRow,
): string | null => {
  if (payeeId !== undefined && payeeId !== null) {
    getPayee(db, payeeId);
    return payeeId;
  }
  if (name === undefined || name === null) {
    return name === null || payeeId === null ? null : receipt.payeeId;
  }
  return receipt.payeeId !== null && isSameName(name, getPayee(db, receipt.payeeId).name)
    ? receipt.payeeId
    : (payeeNamed(db, name) ?? rememberedStore(db, name, receipt) ?? payeeIdFor(db, name));
};

export const correctedStoreOf = (db: Db, input: StoreInput, receipt: ReceiptRow) => {
  const name = givenText(input.payee);
  const payeeId = correctedPayee(db, name, input.payeeId, receipt);
  if (input.printedStore !== undefined) {
    return { payeeId, printedStore: blankToNull(input.printedStore) };
  }
  if (payeeId === receipt.payeeId) {
    return {};
  }
  if (payeeId === null) {
    return { payeeId, printedStore: null };
  }
  const isByName = payeeId !== input.payeeId;
  return { payeeId, printedStore: receipt.printedStore ?? (isByName ? name : null) };
};

export const movePayeeReceipts = (book: Book, from: readonly string[], to: string) => {
  const others = from.filter((id) => id !== to);
  if (others.length === 0) {
    return;
  }
  book.db.update(r.receipts).set({ payeeId: to }).where(inArray(r.receipts.payeeId, others)).run();
  moveStoreAliases(book.db, others, to);
};

const hasReceipts = (db: Db, payeeId: string): boolean =>
  db.select({ id: r.receipts.id }).from(r.receipts).where(eq(r.receipts.payeeId, payeeId)).get() !==
  undefined;

const isPaidAt = (db: Db, receipt: string, payeeId: string): boolean =>
  db.get(
    sql`SELECT 1 FROM receipt_payments rp JOIN transactions t ON t.id = rp.transaction_id
       WHERE rp.receipt_id = ${receipt} AND t.payee_id = ${payeeId}`,
  ) !== undefined;

export const takePayeeOf = (
  book: Book,
  { id, payeeId: own, printedStore }: ReceiptRow,
  { payeeId, payee }: Pick<LedgerTransaction, "payeeId" | "payee">,
) => {
  const { db } = book;
  if (own === null || printedStore === null || payeeId === null || payee === null) {
    return;
  }
  const isStillAsPrinted = isSameName(getPayee(db, own).name, printedStore);
  if (
    own === payeeId ||
    !isStillAsPrinted ||
    storeSimilarity(printedStore, payee) < SIMILAR_PAYEE ||
    areKeptApart(db, own, payeeId) ||
    isPaidAt(db, id, own)
  ) {
    return;
  }
  changeRow(db, r.receipts, id, { payeeId });
  if (hasReceipts(db, own) || isPayeeUsed(db, own)) {
    copyStoreAliases(db, { receipt: id, from: own, to: payeeId });
  } else {
    movePayeeReceipts(book, [own], payeeId);
    mergePayees(book, { target: payeeId, merge: [own] });
  }
};
