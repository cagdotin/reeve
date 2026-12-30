import type { Receipt, ReceiptSummary } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { plural } from "#components/plural";

export const DeleteTargetSchema = Schema.Struct({
  id: Schema.String,
  payee: Schema.NullOr(Schema.String),
  date: Schema.String,
  photoCount: Schema.Finite,
  paymentCount: Schema.Finite,
  applied: Schema.Boolean,
});

export type DeleteTarget = typeof DeleteTargetSchema.Type;

export const summaryTarget = (receipt: ReceiptSummary): DeleteTarget => ({
  id: receipt.id,
  payee: receipt.payee,
  date: receipt.date,
  photoCount: receipt.photoCount,
  paymentCount: receipt.transactionIds.length,
  applied: receipt.status.applied,
});

export const receiptTarget = (receipt: Receipt): DeleteTarget => ({
  id: receipt.id,
  payee: receipt.payee,
  date: receipt.date,
  photoCount: receipt.photos.length,
  paymentCount: receipt.payments.length,
  applied: receipt.status.applied,
});

const ledgerLine = ({
  applied,
  paymentCount,
}: Pick<DeleteTarget, "paymentCount" | "applied">): string => {
  if (paymentCount === 0) {
    return "No transaction is linked, so the ledger does not change.";
  }

  const one = paymentCount === 1;

  if (applied) {
    return `${one ? "The transaction it was applied to stays, and keeps" : `The ${paymentCount} transactions it was applied to stay, and keep`} the split this receipt wrote. Deleting does not put back one category; change that in the register.`;
  }

  return one
    ? "The transaction it is linked to stays as it is, along with any split already on it."
    : `The ${paymentCount} transactions it is linked to stay as they are, along with any split already on them.`;
};

export const deleteConsequences = (
  target: Pick<DeleteTarget, "photoCount" | "paymentCount" | "applied">,
): readonly string[] => [
  target.photoCount === 0
    ? "Its lines and adjustments go with it."
    : `Its lines, adjustments and ${plural(target.photoCount, "photo")} go with it.`,
  ledgerLine(target),
  "You can undo this.",
];
