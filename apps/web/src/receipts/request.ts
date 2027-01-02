import { Receipt, ReceiptLine } from "@reeve/contract/catalog";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";

export const ReceiptRequestSchema = UiSchema.TaggedEnum({
  Creating: {},
  Editing: { receipt: Receipt },
  EditingLine: { line: ReceiptLine },
});

export const receiptPane = definePane(ReceiptRequestSchema);
