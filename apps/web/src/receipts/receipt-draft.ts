import type { Book } from "@reeve/contract";
import type { Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { money, parseMoney } from "#books/format";
import { textOrNull } from "./measures.ts";

export const ReceiptDraftSchema = Schema.Struct({
  store: Schema.String,
  payeeId: Schema.NullOr(Schema.String),
  date: Schema.String,
  time: Schema.String,
  total: Schema.String,
  notes: Schema.String,
});

export type ReceiptDraft = typeof ReceiptDraftSchema.Type;

export const receiptDraftOf = (book: Book, receipt: Receipt): ReceiptDraft => ({
  store: receipt.payee ?? "",
  payeeId: receipt.payeeId,
  date: receipt.date,
  time: receipt.time ?? "",
  total: money(book, receipt.total),
  notes: receipt.notes ?? "",
});

export const readTotal = (book: Book, text: string) => {
  const total = parseMoney(book, text);
  return total === 0 ? null : total;
};

export const receiptProblem = (book: Book, draft: ReceiptDraft): string | null => {
  if (draft.date === "") {
    return "Enter the receipt's date.";
  }
  return readTotal(book, draft.total) === null ? "Enter what the receipt came to." : null;
};

export const isReceiptEdited = (draft: ReceiptDraft, opened: ReceiptDraft) =>
  draft.store !== opened.store ||
  draft.date !== opened.date ||
  draft.time !== opened.time ||
  draft.total !== opened.total ||
  draft.notes !== opened.notes;

const storeChange = ({ payeeId, store }: ReceiptDraft) =>
  payeeId === null ? { payee: textOrNull(store) } : { payeeId };

export const receiptChanges = (book: Book, draft: ReceiptDraft, opened: ReceiptDraft) => {
  const total = readTotal(book, draft.total);
  return {
    ...(draft.store.trim() !== opened.store && storeChange(draft)),
    ...(draft.date !== opened.date && { date: draft.date }),
    ...(draft.time !== opened.time && { time: textOrNull(draft.time) }),
    ...(draft.total !== opened.total && total !== null && { total }),
    ...(draft.notes !== opened.notes && { notes: textOrNull(draft.notes) }),
  };
};
