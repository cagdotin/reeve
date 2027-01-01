import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";

export const ReceiptRequestSchema = UiSchema.TaggedEnum({ Creating: {} });

export const receiptPane = definePane(ReceiptRequestSchema);
