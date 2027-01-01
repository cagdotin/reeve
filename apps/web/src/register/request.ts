import { RegisterRow } from "@reeve/contract";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";
import { ReceiptSourceSchema } from "#receipts/source";
import { RuleDraftSchema } from "#rules/draft";

export const TransactionRequestSchema = UiSchema.TaggedEnum({
  Adding: {},
  Editing: { row: RegisterRow },
  Categorizing: {},
  AddingReceipt: { source: ReceiptSourceSchema },
  WritingRule: { rule: RuleDraftSchema },
});

export type TransactionRequest = typeof TransactionRequestSchema.Type;

export const transactionPane = definePane(TransactionRequestSchema);

export const shownRow = (
  request: TransactionRequest | null,
  rows: readonly RegisterRow[],
): RegisterRow | null =>
  request?._tag === "Editing"
    ? (rows.find(({ postingId }) => postingId === request.row.postingId) ?? request.row)
    : null;
