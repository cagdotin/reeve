import { PersistedReportCondition } from "@reeve/contract/catalog";
import type { ReportCondition, RuleField, RuleOp } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import {
  CONDITION_FIELDS,
  describeValue,
  emptyValue,
  fieldLabel,
  kindOf,
  OP_LABELS,
  opsFor,
  ruleValue,
  valueArity,
} from "#rules/model";
import type { Names } from "#rules/model";

export type HeldCondition = typeof PersistedReportCondition.Type;

export const HeldConditions = Schema.Array(PersistedReportCondition);

export const FIELD_CHOICES = CONDITION_FIELDS.map(({ field, label }) => ({ value: field, label }));

export const BLANK_CONDITION: HeldCondition = { field: "category", op: "is", value: null };

const decode = Schema.decodeUnknownOption(PersistedReportCondition);

const held = (condition: ReportCondition, fallback: HeldCondition): HeldCondition =>
  Option.getOrElse(decode(condition), () => fallback);

export const withField = (condition: HeldCondition, field: RuleField): HeldCondition => {
  const op = opsFor(field).includes(condition.op) ? condition.op : "is";

  return held({ field, op, value: emptyValue(kindOf(field), op) }, condition);
};

export const withOp = (condition: HeldCondition, op: RuleOp): HeldCondition =>
  held({ ...condition, op, value: emptyValue(kindOf(condition.field), op) }, condition);

export const withValue = (condition: HeldCondition, value: Schema.Json): HeldCondition =>
  held({ ...condition, value }, condition);

export const conditionText = (
  condition: ReportCondition,
  names: Names,
  format: (amount: number) => string,
): string => {
  const { field, op } = condition;
  const lead = `${fieldLabel(field)} ${OP_LABELS[op]}`;

  return valueArity(op) === "none"
    ? lead
    : `${lead} ${describeValue(field, ruleValue(condition), names, format)}`;
};

export interface KeyedCondition {
  readonly key: string;
  readonly condition: HeldCondition;
  readonly index: number;
}

export const keyedConditions = (
  conditions: readonly HeldCondition[],
): readonly KeyedCondition[] => {
  const seen = new Map<string, number>();

  return conditions.map((condition, index) => {
    const text = JSON.stringify(condition);
    const copies = seen.get(text) ?? 0;
    seen.set(text, copies + 1);

    return { key: `${text}#${copies}`, condition, index };
  });
};
