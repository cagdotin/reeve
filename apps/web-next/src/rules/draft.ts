import { Rule } from "@reeve/contract/catalog";
import { Schema, Struct } from "effect";

export const RuleDraftSchema = Rule.mapFields(Struct.map(Schema.optionalKey));

export type RuleDraft = typeof RuleDraftSchema.Type;

export const draftForPayee = (payee: string): RuleDraft => ({
  stage: "default",
  conditionsOp: "and",
  conditions: [{ field: "payee", op: "is", value: payee }],
  actions: [{ op: "set", field: "category", value: null }],
});
