import type { Book } from "@reeve/contract";
import { ReceiptUnit } from "@reeve/contract/catalog";
import type { ReceiptLine } from "@reeve/contract/catalog";
import { lineAmount, lineMismatch } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { money, moneyOf, parseMoney } from "#books/format";
import { formatPrice, parsePrice, parseQuantity, textOrNull } from "./measures.ts";

export const LineDraftSchema = Schema.Struct({
  text: Schema.String,
  code: Schema.String,
  quantity: Schema.String,
  unit: Schema.NullOr(ReceiptUnit),
  price: Schema.String,
  total: Schema.String,
  itemCategoryId: Schema.NullOr(Schema.String),
  budgetCategoryId: Schema.NullOr(Schema.String),
});

export type LineDraft = typeof LineDraftSchema.Type;

export const lineDraftOf = (book: Book, line: ReceiptLine): LineDraft => ({
  text: line.text,
  code: line.code ?? "",
  quantity: String(line.quantity),
  unit: line.unit,
  price:
    line.unitPrice === null ? "" : formatPrice(line.unitPrice, (amount) => money(book, amount)),
  total: money(book, line.lineTotal),
  itemCategoryId: line.itemCategoryId,
  budgetCategoryId: line.budgetCategoryId,
});

const readFigures = (book: Book, draft: LineDraft) => {
  const quantity = parseQuantity(draft.quantity);
  const unitPrice = parsePrice(draft.price, moneyOf(book));
  const lineTotal = draft.total.trim() === "" ? null : parseMoney(book, draft.total);
  return { quantity, unitPrice, lineTotal };
};

export const withFigure = (
  book: Book,
  draft: LineDraft,
  change: Partial<Pick<LineDraft, "price" | "quantity">>,
): LineDraft => {
  const next = { ...draft, ...change };
  const { quantity, unitPrice } = readFigures(book, next);
  return quantity === null || unitPrice === null
    ? next
    : { ...next, total: money(book, lineAmount(quantity, unitPrice)) };
};

export const draftMismatch = (book: Book, draft: LineDraft): number | null => {
  const { lineTotal, quantity, unitPrice } = readFigures(book, draft);
  return quantity === null || lineTotal === null
    ? null
    : lineMismatch({ quantity, unitPrice, lineTotal });
};

export const lineProblem = (book: Book, draft: LineDraft): string | null => {
  const { lineTotal, quantity, unitPrice } = readFigures(book, draft);
  if (quantity === null) {
    return "The quantity is not a number.";
  }
  if (unitPrice === null && draft.price.trim() !== "") {
    return "The price is not an amount.";
  }
  return lineTotal === null ? "The total is not an amount." : null;
};

const DRAFT_KEYS = Object.keys(LineDraftSchema.fields);

export const isLineEdited = (draft: LineDraft, opened: LineDraft) => {
  const before = new Map(Object.entries(opened));
  const after = new Map(Object.entries(draft));
  return DRAFT_KEYS.some((key) => before.get(key) !== after.get(key));
};

export const lineChanges = (book: Book, draft: LineDraft, opened: LineDraft) => {
  const { lineTotal, quantity, unitPrice } = readFigures(book, draft);
  return {
    ...(draft.text !== opened.text && { text: draft.text.trim() }),
    ...(draft.code !== opened.code && { code: textOrNull(draft.code) }),
    ...(draft.quantity !== opened.quantity && quantity !== null && { quantity }),
    ...(draft.unit !== opened.unit && { unit: draft.unit }),
    ...(draft.price !== opened.price && { unitPrice }),
    ...((draft.total !== opened.total ||
      draft.quantity !== opened.quantity ||
      draft.price !== opened.price) &&
      lineTotal !== null && { lineTotal }),
    ...(draft.itemCategoryId !== opened.itemCategoryId && {
      itemCategoryId: draft.itemCategoryId,
    }),
    ...(draft.budgetCategoryId !== opened.budgetCategoryId && {
      budgetCategoryId: draft.budgetCategoryId,
    }),
  };
};
