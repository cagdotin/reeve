import type {
  ReceiptAdjustmentChange,
  ReceiptAdjustmentInput,
  ReceiptInput,
  ReceiptLineChange,
} from "@reeve/contract/catalog";
import { lineAmount } from "@reeve/contract/receipts";
import { dayToInt } from "@reeve/contract/rules";
import { eq } from "drizzle-orm";
import { invalid, newId, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import { blankToNull } from "../ledger/text.ts";
import { aliasMatch, rememberPackSize } from "./aliases.ts";
import { checkBudgetCategory, itemCategoryRow } from "./categories.ts";
import { productRow } from "./context.ts";
import { linkPayment, suggestMatches } from "./matching.ts";
import { changeParts } from "./parts.ts";
import { trashReceiptFolder } from "./photos.ts";
import * as r from "./schema.ts";
import { correctedStoreOf, storeOf } from "./store.ts";
import type { ReceiptLineInput } from "./types.ts";
import { getReceipt, receiptRow } from "./view.ts";
import type { ReceiptRow } from "./view.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

type LineRow = typeof r.receiptLines.$inferSelect;

type ReceiptChange = BookInput<"update_receipt">;

type ReceiptParts = Pick<
  ReceiptChange,
  "lines" | "removeLines" | "adjustments" | "removeAdjustments"
>;

type Text = string | null | undefined;

const textOrNull = (text: Text) => (blankToNull(text) === null ? null : (text ?? null));

const givenText = (text: Text) => (text === undefined ? undefined : textOrNull(text));

const checkTotal = (total: number) => {
  if (total === 0) {
    invalid("A receipt's total can't be zero: enter what was paid");
  }
};

const lineAmounts = (input: ReceiptLineInput, label: string) => {
  if (input.text.trim() === "") {
    invalid(`${label} needs its text`);
  }
  const quantity = input.quantity ?? 1;
  if (!Number.isFinite(quantity)) {
    invalid(`${label}: quantity is a number`);
  }
  const unit = input.unit ?? null;
  const unitPrice = input.unitPrice ?? null;
  if (unitPrice !== null && !Number.isFinite(unitPrice)) {
    invalid(`${label}: unitPrice is a number`);
  }
  const lineTotal =
    input.lineTotal ??
    (unitPrice === null
      ? invalid(`${label} "${input.text}" needs lineTotal or unitPrice`)
      : lineAmount(quantity, unitPrice));
  if (!Number.isSafeInteger(lineTotal)) {
    invalid(`${label}'s total is a whole number of minor units`);
  }
  return { quantity, unit, unitPrice, lineTotal };
};

const lineProduct = (
  db: Db,
  payeeId: string | null,
  input: ReceiptLineInput,
  code: string | null,
) => {
  const packSize = input.packSize ?? null;
  if (input.productId === undefined) {
    const match = aliasMatch(db, payeeId, input.text, code);
    return {
      productId: match?.productId ?? null,
      packSize: packSize ?? match?.packSize ?? null,
    };
  }
  if (input.productId !== null) {
    productRow(db, input.productId);
  }
  return { productId: input.productId, packSize };
};

const lineValues = (
  db: Db,
  payeeId: string | null,
  input: ReceiptLineInput,
  label: string,
): Omit<LineRow, "id" | "receiptId" | "position" | "appliedCategoryId"> => {
  const amounts = lineAmounts(input, label);
  const code = textOrNull(input.code);
  const { productId, packSize } = lineProduct(db, payeeId, input, code);
  if (packSize !== null && !(packSize > 0)) {
    invalid(`${label}: packSize is more than zero`);
  }
  if (input.itemCategoryId !== undefined && input.itemCategoryId !== null) {
    itemCategoryRow(db, input.itemCategoryId);
  }
  checkBudgetCategory(db, input.budgetCategoryId);
  return {
    text: input.text,
    code,
    ...amounts,
    packSize,
    productId,
    itemCategoryId: input.itemCategoryId ?? null,
    budgetCategoryId: input.budgetCategoryId ?? null,
    notes: textOrNull(input.notes),
  };
};

const insertLine = (
  db: Db,
  { payeeId }: ReceiptRow,
  part: Pick<LineRow, "id" | "receiptId" | "position">,
  line: ReceiptLineInput,
) => {
  db.insert(r.receiptLines)
    .values({ ...part, ...lineValues(db, payeeId, line, `Line ${part.position}`) })
    .run();
};

const insertAdjustment = (
  db: Db,
  part: Pick<LineRow, "id" | "receiptId" | "position">,
  { kind, amount, description }: ReceiptAdjustmentInput,
) => {
  db.insert(r.receiptAdjustments)
    .values({ ...part, kind, amount, description: textOrNull(description) })
    .run();
};

interface Added {
  readonly id: string;
  readonly created: boolean;
}

export const addedReceipt = (book: Book, { id, created }: Added) => {
  const receipt = getReceipt(book, id);
  return {
    receipt,
    created,
    suggestions: receipt.status.matched ? [] : suggestMatches(book, id, 5),
  };
};

const receiptNamed = (db: Db, externalId: string) =>
  db
    .select({ id: r.receipts.id })
    .from(r.receipts)
    .where(eq(r.receipts.externalId, externalId))
    .get()?.id;

export const createReceipt = (book: Book, input: ReceiptInput): Added => {
  const { db } = book;
  const externalId = textOrNull(input.externalId);
  if (externalId !== null) {
    const existing = receiptNamed(db, externalId);
    if (existing !== undefined) {
      return { id: existing, created: false };
    }
  }
  checkTotal(input.total);
  const id = newId();
  db.insert(r.receipts)
    .values({
      id,
      ...storeOf(db, input),
      date: dayToInt(input.date),
      time: textOrNull(input.time),
      total: input.total,
      paidOutside: input.paidOutside ?? null,
      notes: textOrNull(input.notes),
      externalId,
      createdAt: nowMillis(),
    })
    .run();
  const receipt = receiptRow(book, id);
  for (const [index, line] of (input.lines ?? []).entries()) {
    insertLine(db, receipt, { id: newId(), receiptId: id, position: index + 1 }, line);
  }
  for (const [index, adjustment] of (input.adjustments ?? []).entries()) {
    insertAdjustment(db, { id: newId(), receiptId: id, position: index + 1 }, adjustment);
  }
  for (const payment of input.payments ?? []) {
    const link = { receipt: id, transaction: payment.transactionId };
    linkPayment(
      book,
      payment.amount === undefined ? link : { ...link, amount: payment.amount },
      "person",
    );
  }
  return { id, created: true };
};

export const deleteReceipt = (book: Book, id: string) => {
  receiptRow(book, id);
  book.db.delete(r.receipts).where(eq(r.receipts.id, id)).run();
  trashReceiptFolder(book, id);
  return { deleted: id };
};

export const lineRow = (db: Db, id: string): LineRow =>
  db.select().from(r.receiptLines).where(eq(r.receiptLines.id, id)).get() ??
  notFound("receipt line", id);

type Sorting = Pick<LineRow, "productId" | "itemCategoryId" | "budgetCategoryId">;

const isSortedAlike = (a: Sorting, b: Sorting) =>
  a.productId === b.productId &&
  a.itemCategoryId === b.itemCategoryId &&
  a.budgetCategoryId === b.budgetCategoryId;

const changeLine = (
  db: Db,
  { payeeId }: ReceiptRow,
  row: LineRow,
  input: Omit<ReceiptLineChange, "id" | "before">,
) => {
  const repriced =
    input.lineTotal === undefined &&
    (input.quantity !== undefined || input.unitPrice !== undefined);
  const unitPrice = input.unitPrice === undefined ? row.unitPrice : input.unitPrice;
  const kept: ReceiptLineInput = {
    text: input.text ?? row.text,
    code: input.code === undefined ? row.code : input.code,
    quantity: input.quantity ?? row.quantity,
    unit: input.unit === undefined ? row.unit : input.unit,
    unitPrice,
    productId: input.productId === undefined ? row.productId : input.productId,
    itemCategoryId: input.itemCategoryId === undefined ? row.itemCategoryId : input.itemCategoryId,
    budgetCategoryId:
      input.budgetCategoryId === undefined ? row.budgetCategoryId : input.budgetCategoryId,
    packSize: input.packSize === undefined ? row.packSize : input.packSize,
    notes: input.notes === undefined ? row.notes : input.notes,
  };

  const merged =
    repriced && unitPrice !== null
      ? kept
      : { ...kept, lineTotal: input.lineTotal ?? row.lineTotal };

  const values = lineValues(db, payeeId, merged, `Line ${row.position}`);
  changeRow(db, r.receiptLines, row.id, {
    ...values,
    appliedCategoryId: isSortedAlike(row, values) ? undefined : null,
  });
  if (input.packSize !== undefined && values.productId !== null) {
    rememberPackSize(db, {
      productId: values.productId,
      payeeId,
      text: values.text,
      code: values.code,
      packSize: values.packSize,
    });
  }
};

const changeLines = (book: Book, id: string, { lines, removeLines }: ReceiptParts) => {
  const { db } = book;
  const receipt = receiptRow(book, id);
  changeParts<ReceiptLineChange>(db, "line", id, {
    entries: lines,
    remove: removeLines,
    insert: (part, { text, ...line }) => {
      insertLine(
        db,
        receipt,
        part,
        text === undefined ? invalid("A new line needs its text") : { ...line, text },
      );
    },
    change: (part, line) => {
      changeLine(db, receipt, lineRow(db, part.id), line);
    },
  });
};

const changeAdjustments = (
  { db }: Book,
  id: string,
  { adjustments, removeAdjustments }: ReceiptParts,
) => {
  changeParts<ReceiptAdjustmentChange>(db, "adjustment", id, {
    entries: adjustments,
    remove: removeAdjustments,
    insert: (part, { kind, amount, description = null }) => {
      insertAdjustment(
        db,
        part,
        kind === undefined || amount === undefined
          ? invalid("A new adjustment needs its kind and amount")
          : { kind, amount, description },
      );
    },
    change: (part, { kind, amount, description }) => {
      changeRow(db, r.receiptAdjustments, part.id, {
        kind,
        amount,
        description: givenText(description),
      });
    },
  });
};

const isPaidHere = (db: Db, receiptId: string): boolean =>
  db
    .select({ id: r.receiptPayments.id })
    .from(r.receiptPayments)
    .where(eq(r.receiptPayments.receiptId, receiptId))
    .get() !== undefined;

const changeHeader = (book: Book, id: string, input: ReceiptChange) => {
  const { db } = book;
  const store = correctedStoreOf(db, input, receiptRow(book, id));
  if (input.total !== undefined) {
    checkTotal(input.total);
  }
  if ((input.paidOutside ?? null) !== null && isPaidHere(db, id)) {
    invalid(
      "A transaction pays this receipt: unlink it before saying it was paid outside the book",
    );
  }
  const externalId = givenText(input.externalId);
  if (externalId !== undefined && externalId !== null) {
    const other = receiptNamed(db, externalId);
    if (other !== undefined && other !== id) {
      invalid(`Receipt ${other} already has externalId ${externalId}`);
    }
  }
  changeRow(db, r.receipts, id, {
    ...store,
    date: input.date === undefined ? undefined : dayToInt(input.date),
    time: givenText(input.time),
    total: input.total,
    paidOutside: input.paidOutside,
    notes: givenText(input.notes),
    externalId,
  });
};

export const updateReceipt = (book: Book, input: ReceiptChange) => {
  const { id, lines, removeLines, adjustments, removeAdjustments, ...header } = input;
  changeHeader(book, id, input);
  changeLines(book, id, input);
  changeAdjustments(book, id, input);
  return { isHeaderGiven: Object.keys(header).length > 0 };
};
