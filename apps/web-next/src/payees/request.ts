import { PayeeActivity } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";
import { RuleDraftSchema } from "#rules/draft";

export const PayeeRequestSchema = UiSchema.TaggedEnum({
  Creating: {},
  Editing: { payee: PayeeActivity },
  WritingRule: { rule: RuleDraftSchema, back: PayeeActivity },
  Merging: { payees: Schema.Array(PayeeActivity) },
  Deleting: { payees: Schema.Array(PayeeActivity) },
});

export type PayeeRequest = typeof PayeeRequestSchema.Type;

export const payeePane = definePane(PayeeRequestSchema);
