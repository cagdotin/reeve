import { ReceiptInput } from "@reeve/contract/catalog";
import type { AdjustmentKind } from "@reeve/contract/catalog";
import { lineAmount } from "@reeve/contract/receipts";
import { dayToInt } from "@reeve/contract/rules";
import { Schema } from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Book operations run synchronously inside a node:sqlite transaction, so the file work beside them stays synchronous.
import { existsSync, readFileSync } from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Book operations run synchronously inside a node:sqlite transaction, so the file work beside them stays synchronous.
import nodePath from "node:path";
import { asc, eq, inArray } from "drizzle-orm";
import { invalid, newId, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import { getPayee, payeeIdFor } from "../ledger/payees.ts";
import { nextPlace } from "../ledger/order.ts";
import { blankToNull } from "../ledger/text.ts";
import { aliasMatch, rememberPackSize } from "./aliases.ts";
import { checkBudgetCategory, itemCategoryRow } from "./categories.ts";
import { productRow } from "./context.ts";
import { linkPayment, suggestMatches } from "./matching.ts";
import { trashReceiptFolder } from "./photos.ts";
import * as r from "./schema.ts";
import type { ReceiptLineInput } from "./types.ts";
import { getReceipt, receiptRow } from "./view.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

type LineRow = typeof r.receiptLines.$inferSelect;

type Text = string | null | undefined;

const textOrNull = (text: Text) => (blankToNull(text) === null ? null : (text ?? null));

const givenText = (text: Text) => (text === undefined ? undefined : textOrNull(text));

const checkTotal = (total: number) => {
  if (total === 0) {
    invalid("A receipt's total can't be zero: enter what was paid");
  }
};

const storeOf = (
  db: Db,
  input: { readonly payee?: string | null; readonly payeeId?: string | null },
): string | null | undefined => {
  if (input.payeeId !== undefined && input.payeeId !== null) {
    getPayee(db, input.payeeId);
    return input.payeeId;
  }
  if (input.payee !== undefined) {
    return payeeIdFor(db, input.payee);
  }
  return input.payeeId === null ? null : undefined;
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

const lineIds = (db: Db, receiptId: string) =>
  db
    .select({ id: r.receiptLines.id })
    .from(r.receiptLines)
    .where(eq(r.receiptLines.receiptId, receiptId))
    .orderBy(asc(r.receiptLines.position))
    .all()
    .map((row) => row.id);

const renumberLines = (db: Db, ids: readonly string[]) => {
  for (const [index, id] of ids.entries()) {
    changeRow(db, r.receiptLines, id, { position: index + 1 });
  }
};

const insertLines = (
  book: Book,
  receiptId: string,
  lines: readonly ReceiptLineInput[],
  before: string | null = null,
) => {
  const { db } = book;
  const receipt = receiptRow(book, receiptId);
  const existing = lineIds(db, receiptId);
  if (before !== null && !existing.includes(before)) {
    notFound("receipt line", before);
  }
  const added = lines.map((line, index) => {
    const id = newId();
    db.insert(r.receiptLines)
      .values({
        id,
        receiptId,
        position: existing.length + index + 1,
        ...lineValues(db, receipt.payeeId, line, `Line ${existing.length + index + 1}`),
      })
      .run();
    return id;
  });

  if (before !== null) {
    const at = existing.indexOf(before);
    renumberLines(db, [...existing.slice(0, at), ...added, ...existing.slice(at)]);
  }
};

const insertAdjustment = (
  db: Db,
  receiptId: string,
  input: {
    readonly kind: AdjustmentKind;
    readonly amount: number;
    readonly description?: string | null;
  },
) => {
  db.insert(r.receiptAdjustments)
    .values({
      id: newId(),
      receiptId,
      position: nextPlace(
        db,
        r.receiptAdjustments,
        r.receiptAdjustments.position,
        eq(r.receiptAdjustments.receiptId, receiptId),
      ),
      kind: input.kind,
      amount: input.amount,
      description: textOrNull(input.description),
    })
    .run();
};

const createResult = (book: Book, id: string, created: boolean) => {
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

export const createReceipt = (book: Book, input: ReceiptInput) => {
  const { db } = book;
  const externalId = textOrNull(input.externalId);
  if (externalId !== null) {
    const existing = receiptNamed(db, externalId);
    if (existing !== undefined) {
      return createResult(book, existing, false);
    }
  }
  checkTotal(input.total);
  const id = newId();
  db.insert(r.receipts)
    .values({
      id,
      payeeId: storeOf(db, input) ?? null,
      date: dayToInt(input.date),
      time: textOrNull(input.time),
      total: input.total,
      notes: textOrNull(input.notes),
      externalId,
      createdAt: nowMillis(),
    })
    .run();
  insertLines(book, id, input.lines ?? []);
  for (const adjustment of input.adjustments ?? []) {
    insertAdjustment(db, id, adjustment);
  }
  for (const payment of input.payments ?? []) {
    const link = { receipt: id, transaction: payment.transactionId };
    linkPayment(book, payment.amount === undefined ? link : { ...link, amount: payment.amount });
  }
  return createResult(book, id, true);
};

const decodeReceipts = Schema.decodeUnknownSync(
  Schema.Union([ReceiptInput, Schema.Array(ReceiptInput)]),
);

export const importReceipts = (book: Book, input: BookInput<"import_receipts">) => {
  let text: string;
  if (input.path !== undefined) {
    if (input.content !== undefined) {
      invalid("Give a path or content, not both");
    }
    const path = nodePath.resolve(input.path);
    if (!existsSync(path)) {
      invalid(`${path} does not exist`);
    }
    text = readFileSync(path, "utf-8");
  } else if (input.content === undefined) {
    return invalid("Give a path or content");
  } else {
    text = input.content;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return invalid(`Not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  let decoded: ReceiptInput | readonly ReceiptInput[];
  try {
    decoded = decodeReceipts(parsed);
  } catch (error) {
    return invalid(`Not a receipt: ${error instanceof Error ? error.message : String(error)}`);
  }
  const list = "total" in decoded ? [decoded] : decoded;
  return list.map((receipt) => createReceipt(book, receipt));
};

export const updateReceipt = (book: Book, input: BookInput<"update_receipt">) => {
  const { db } = book;
  receiptRow(book, input.id);
  const payeeId = storeOf(db, input);
  if (input.total !== undefined) {
    checkTotal(input.total);
  }
  const externalId = givenText(input.externalId);
  if (externalId !== undefined && externalId !== null) {
    const other = receiptNamed(db, externalId);
    if (other !== undefined && other !== input.id) {
      invalid(`Receipt ${other} already has externalId ${externalId}`);
    }
  }
  changeRow(db, r.receipts, input.id, {
    payeeId,
    date: input.date === undefined ? undefined : dayToInt(input.date),
    time: givenText(input.time),
    total: input.total,
    notes: givenText(input.notes),
    externalId,
  });
  return getReceipt(book, input.id);
};

export const deleteReceipt = (book: Book, id: string) => {
  receiptRow(book, id);
  book.db.delete(r.receipts).where(eq(r.receipts.id, id)).run();
  trashReceiptFolder(book, id);
  return { deleted: id };
};

export const addLines = (book: Book, input: BookInput<"add_receipt_lines">) => {
  insertLines(book, input.receipt, input.lines, input.before ?? null);
  return getReceipt(book, input.receipt);
};

export const lineRow = (db: Db, id: string): LineRow =>
  db.select().from(r.receiptLines).where(eq(r.receiptLines.id, id)).get() ??
  notFound("receipt line", id);

type Sorting = Pick<LineRow, "productId" | "itemCategoryId" | "budgetCategoryId">;

const isSortedAlike = (a: Sorting, b: Sorting) =>
  a.productId === b.productId &&
  a.itemCategoryId === b.itemCategoryId &&
  a.budgetCategoryId === b.budgetCategoryId;

export const updateLine = (book: Book, input: BookInput<"update_receipt_line">) => {
  const { db } = book;
  const row = lineRow(db, input.id);
  const receipt = receiptRow(book, row.receiptId);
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

  const values = lineValues(db, receipt.payeeId, merged, `Line ${row.position}`);
  changeRow(db, r.receiptLines, row.id, {
    ...values,
    appliedCategoryId: isSortedAlike(row, values) ? undefined : null,
  });
  if (input.packSize !== undefined && values.productId !== null) {
    rememberPackSize(db, {
      productId: values.productId,
      payeeId: receipt.payeeId,
      text: values.text,
      code: values.code,
      packSize: values.packSize,
    });
  }
  return getReceipt(book, row.receiptId);
};

export const deleteLines = (book: Book, input: BookInput<"delete_receipt_lines">) => {
  const { db } = book;
  receiptRow(book, input.receipt);
  for (const id of input.ids) {
    if (lineRow(db, id).receiptId !== input.receipt) {
      invalid(`Line ${id} is not on receipt ${input.receipt}`);
    }
  }

  if (input.ids.length > 0) {
    db.delete(r.receiptLines)
      .where(inArray(r.receiptLines.id, [...input.ids]))
      .run();
  }
  renumberLines(db, lineIds(db, input.receipt));
  return getReceipt(book, input.receipt);
};

export const reorderLines = (book: Book, input: BookInput<"reorder_receipt_lines">) => {
  const { db } = book;
  receiptRow(book, input.receipt);
  const existing = lineIds(db, input.receipt);
  for (const id of input.ids) {
    if (!existing.includes(id)) {
      invalid(`Line ${id} is not on receipt ${input.receipt}`);
    }
  }
  renumberLines(db, [...new Set([...input.ids, ...existing])]);
  return getReceipt(book, input.receipt);
};

export const addAdjustment = (book: Book, input: BookInput<"add_receipt_adjustment">) => {
  receiptRow(book, input.receipt);
  insertAdjustment(book.db, input.receipt, input);
  return getReceipt(book, input.receipt);
};

const adjustmentRow = (db: Db, id: string) =>
  db.select().from(r.receiptAdjustments).where(eq(r.receiptAdjustments.id, id)).get() ??
  notFound("receipt adjustment", id);

export const updateAdjustment = (book: Book, input: BookInput<"update_receipt_adjustment">) => {
  const { db } = book;
  const row = adjustmentRow(db, input.id);
  changeRow(db, r.receiptAdjustments, row.id, {
    kind: input.kind,
    amount: input.amount,
    description: givenText(input.description),
  });
  return getReceipt(book, row.receiptId);
};

export const deleteAdjustment = (book: Book, id: string) => {
  const row = adjustmentRow(book.db, id);
  book.db.delete(r.receiptAdjustments).where(eq(r.receiptAdjustments.id, id)).run();
  return getReceipt(book, row.receiptId);
};
