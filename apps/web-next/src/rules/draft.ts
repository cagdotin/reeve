import { Rule } from "@reeve/contract/catalog";
import type { RuleCondition } from "@reeve/contract/catalog";
import { Schema, Struct } from "effect";
import { newAction, newCondition } from "./model.ts";

export const RuleDraftSchema = Rule.mapFields(Struct.map(Schema.optionalKey));

export type RuleDraft = typeof RuleDraftSchema.Type;

export const draftForPayee = (payee: string, category: string | null): RuleDraft => ({
  stage: "default",
  conditionsOp: "and",
  conditions: [{ field: "payee", op: "is", value: payee }],
  actions: [{ op: "set", field: "category", value: category }],
});

export const draftForAccount = (account: string): RuleDraft => ({
  conditions: [{ field: "account", op: "is", value: account }, newCondition()],
});

export const duplicateDraft = (rule: Rule): RuleDraft => {
  const actions = rule.actions.filter(({ op }) => op !== "link-schedule");

  return {
    stage: rule.stage,
    conditionsOp: rule.conditionsOp,
    conditions: rule.conditions,
    actions: actions.length === 0 ? [newAction()] : actions,
  };
};

const SCHEDULE_FIELDS: readonly { readonly field: string; readonly ops: readonly string[] }[] = [
  { field: "payee", ops: ["is"] },
  { field: "account", ops: ["is"] },
  { field: "amount", ops: ["is", "isapprox", "isbetween"] },
  { field: "date", ops: ["is", "isapprox"] },
];

export const scheduleConditions = (
  conditions: readonly RuleCondition[],
): ReadonlySet<RuleCondition> =>
  new Set(
    SCHEDULE_FIELDS.flatMap(({ field, ops }) => {
      const found = conditions.find((each) => each.field === field && ops.includes(each.op));

      return found === undefined ? [] : [found];
    }),
  );
