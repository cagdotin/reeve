import {
  Rule,
  RuleAction,
  RuleCondition,
  RuleConditionsOp,
  RuleStage,
} from "@reeve/contract/catalog";
import { ruleCategory } from "@reeve/contract/rules";
import { Schema, Struct } from "effect";
import { keyed } from "#components/keyed-rows";
import type { RuleDraft } from "./draft.ts";
import {
  emptyValue,
  fieldLabel,
  kindOf,
  newAction,
  newCondition,
  opsFor,
  valueArity,
} from "./model.ts";

const keyedOf = <S extends Schema.Top>(value: S) => Schema.Struct({ id: Schema.Finite, value });

export const RuleFieldsSchema = Rule.mapFields(Struct.omit(["id"]));

export type RuleFields = typeof RuleFieldsSchema.Type;

export const EditedRuleSchema = Schema.Struct({
  stage: RuleStage,
  conditionsOp: RuleConditionsOp,
  conditions: Schema.Array(keyedOf(RuleCondition)),
  actions: Schema.Array(keyedOf(RuleAction)),
});

export type EditedRule = typeof EditedRuleSchema.Type;

export const openedRule = (draft: RuleDraft): EditedRule => ({
  stage: draft.stage ?? "default",
  conditionsOp: draft.conditionsOp ?? "and",
  conditions: keyed(draft.conditions ?? [newCondition()]),
  actions: keyed(draft.actions ?? [newAction()]),
});

export const fieldsOf = ({ actions, conditions, conditionsOp, stage }: EditedRule): RuleFields => ({
  stage,
  conditionsOp,
  conditions: conditions.map(({ value }) => value),
  actions: actions.map(({ value }) => value),
});

export const isEdited = (edited: EditedRule, draft: RuleDraft) =>
  JSON.stringify(fieldsOf(edited)) !== JSON.stringify(fieldsOf(openedRule(draft)));

export const withField = (
  condition: RuleCondition,
  field: RuleCondition["field"],
): RuleCondition => {
  const op = opsFor(field).includes(condition.op) ? condition.op : "is";

  return { field, op, value: emptyValue(kindOf(field), op) };
};

export const withOp = (condition: RuleCondition, op: RuleCondition["op"]): RuleCondition => ({
  field: condition.field,
  op,
  value: emptyValue(kindOf(condition.field), op),
});

export type SetAction = Extract<RuleAction, { readonly op: "set" }>;

export const ACTION_OPS = [
  { value: "set", label: "Set" },
  { value: "prepend-notes", label: "Prepend to notes" },
  { value: "append-notes", label: "Append to notes" },
  { value: "delete-transaction", label: "Delete transaction" },
] as const;

export type EditableOp = (typeof ACTION_OPS)[number]["value"];

export const actionWithOp = (op: EditableOp): RuleAction =>
  ({
    set: newAction(),
    "prepend-notes": { op: "prepend-notes", value: "" } as const,
    "append-notes": { op: "append-notes", value: "" } as const,
    "delete-transaction": { op: "delete-transaction" } as const,
  })[op];

export const withSetField = (action: SetAction, field: SetAction["field"]): SetAction => {
  const value = emptyValue(kindOf(field), "is");

  return action.splitIndex === undefined
    ? { op: "set", field, value }
    : { op: "set", field, value, splitIndex: action.splitIndex };
};

export type ValueMode = "value" | "template" | "formula";

export const withMode = (action: SetAction, mode: ValueMode): SetAction => {
  const { formula, template, ...plain } = action;

  return {
    value: plain,
    template: { ...plain, template: template ?? "" },
    formula: { ...plain, formula: formula ?? "=" },
  }[mode];
};

export const modeOf = ({ formula, template }: SetAction): ValueMode => {
  if (template !== undefined) {
    return "template";
  }

  return formula === undefined ? "value" : "formula";
};

export const newCategory = (draft: RuleDraft, actions: readonly RuleAction[]): string | null => {
  const category = ruleCategory(actions);
  const previous = draft.id === undefined ? null : ruleCategory(draft.actions ?? []);

  return category === previous ? null : category;
};

export const deletesTransactions = ({ actions }: Pick<RuleFields, "actions">) =>
  actions.some(({ op }) => op === "delete-transaction");

export const unfilledCondition = (conditions: readonly RuleCondition[]): string | null => {
  const open = conditions.find(({ op, value }) => op === "is" && value === null);

  return open === undefined
    ? null
    : `"Nothing" matches every transaction with no ${fieldLabel(open.field).toLowerCase()}. Choose one to narrow it.`;
};

export const takesValue = ({ op }: RuleCondition) => valueArity(op) !== "none";

export const transactions = (count: number, adjective = "") =>
  `${count} ${adjective === "" ? "" : `${adjective} `}${count === 1 ? "transaction" : "transactions"}`;

export const matchingText = (total: number) =>
  total === 0
    ? "No existing transaction matches."
    : `${transactions(total, "existing")} ${total === 1 ? "matches" : "match"}.`;

export const savingText = (
  { recategorizes, total }: { readonly total: number; readonly recategorizes: number },
  category: string,
): string | null => {
  if (recategorizes === 0) {
    return null;
  }

  return recategorizes === total
    ? `Saving will set ${category} on ${transactions(total, "existing")}.`
    : `Saving will set ${category} on ${recategorizes} of them.`;
};

export const scopedText = (
  { count, total }: { readonly total: number; readonly count: number },
  where: string,
) => (count === total ? `All on ${where}.` : `${count} of them on ${where}.`);

export const refusalOf = ({ actions }: Pick<RuleFields, "actions">): string | null =>
  actions.length === 0 ? "A rule needs an action." : null;
