import type { Rule, RuleAction, RuleCondition } from "@reeve/contract/catalog";
import { accountLimits } from "@reeve/contract/rules";
import { Match } from "effect";
import { describeValue, fieldLabel, OP_LABELS, ruleValue, valueArity } from "./model.ts";
import type { Names } from "./model.ts";

export interface Clause {
  readonly lead: string;
  readonly value: string;
}

type Format = (amount: number) => string;

const lowerField = (field: string) => fieldLabel(field).toLowerCase();

export const conditionClause = (
  condition: RuleCondition,
  names: Names,
  format: Format,
): Clause => ({
  lead: `${lowerField(condition.field)} ${OP_LABELS[condition.op]}`,
  value:
    valueArity(condition.op) === "none"
      ? ""
      : describeValue(condition.field, ruleValue(condition), names, format, condition.op),
});

const SPLIT_METHODS = {
  "fixed-amount": "a fixed amount of",
  "fixed-percent": "a percent of",
  remainder: "what remains",
  formula: "the formula",
} as const;

const splitOf = (index: number | undefined) =>
  index === undefined || index === 0 ? "" : ` on split ${index}`;

export const actionClause = (action: RuleAction, names: Names, format: Format): Clause =>
  Match.value(action).pipe(
    Match.discriminatorsExhaustive("op")({
      set: (change) => {
        const { field, formula, splitIndex, template } = change;
        const lead = `set ${lowerField(field)}${splitOf(splitIndex)} to`;
        if (template !== undefined) {
          return { lead: `${lead} the template`, value: template };
        }
        return formula === undefined
          ? { lead, value: describeValue(field, ruleValue(change), names, format) }
          : { lead: `${lead} the formula`, value: formula };
      },
      "set-split-amount": ({ formula, method, splitIndex, value }) => ({
        lead: `give split ${splitIndex} ${SPLIT_METHODS[method]}`,
        value: {
          formula: formula ?? "",
          "fixed-percent": `${value ?? 0}%`,
          "fixed-amount": format(value ?? 0),
          remainder: "",
        }[method],
      }),
      "link-schedule": () => ({ lead: "link it to its schedule", value: "" }),
      "prepend-notes": ({ value }) => ({ lead: "put before its notes", value }),
      "append-notes": ({ value }) => ({ lead: "add to its notes", value }),
      "delete-transaction": () => ({ lead: "delete it", value: "" }),
    }),
  );

export const clauseText = ({ lead, value }: Clause) => (value === "" ? lead : `${lead} ${value}`);

export const ruleSentence = (rule: Rule, names: Names, format: Format): string => {
  if (rule.unreadable !== undefined) {
    return `A rule reeve cannot read: ${rule.unreadable.reason}`;
  }
  const conditions = rule.conditions
    .map((each) => clauseText(conditionClause(each, names, format)))
    .join(rule.conditionsOp === "and" ? " and " : " or ");
  const actions = rule.actions
    .map((each) => clauseText(actionClause(each, names, format)))
    .join(" and ");
  return `If ${conditions === "" ? "nothing, which never matches" : conditions}, ${actions === "" ? "do nothing" : actions}`;
};

export const reachText = (
  { conditions, conditionsOp }: Pick<Rule, "conditions" | "conditionsOp">,
  names: Names,
  format: Format,
): string => {
  const limits = accountLimits({ conditions, conditionsOp });
  if (limits.length > 0) {
    return `Applies only where ${limits
      .map((each) => clauseText(conditionClause(each, names, format)))
      .join(conditionsOp === "and" ? " and " : " or ")}.`;
  }
  return conditions.some(({ field }) => field === "account")
    ? "Applies to every account: with Match any, its other conditions can match on any account."
    : "Applies to every account.";
};
