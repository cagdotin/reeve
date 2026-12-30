import { Predicate } from "effect";
import type { Html } from "effect/ui/html";
import { RULE_SENTENCES, RULES } from "../../monte-carlo/choices.ts";
import type { RuleField } from "../../monte-carlo/choices.ts";
import { PlanEdit } from "../../monte-carlo/plan.ts";
import type { RuleChangeMeta } from "../../monte-carlo/plan.ts";
import { pickFrom } from "../pick-from.ts";
import { Captioned, Group, MoneyInput, NumberInput, PercentInput } from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";

const RuleInput = <M>(
  h: Html.H<M>,
  options: RuleField & {
    readonly value: number;
    readonly edited: (change: RuleChangeMeta) => M;
  },
) => {
  const { edited, field, label, unit, value } = options;

  const shared = {
    key: field,
    label,
    value,
    class: "w-16",
    onCommit: (next: number) => edited({ [field]: next }),
  };

  return {
    percent: () => PercentInput(h, shared),
    times: () => NumberInput(h, { ...shared, min: 1, max: 10 }),
    years: () => NumberInput(h, { ...shared, min: 1, max: 30, whole: true }),
  }[unit]();
};

export const WithdrawalRule = <M>(h: Html.H<M>, { onEdit, plan }: PlanOptions<M>) => {
  const { minimumSpending, withdrawalRule } = plan;
  const { type } = withdrawalRule;
  const edited = (change: RuleChangeMeta) => onEdit(PlanEdit.ChangedRule({ change }));
  const sentences = RULE_SENTENCES[type];

  return [
    Group(h, "Withdrawal rule", [
      Captioned(
        h,
        "Rule",
        pickFrom(h, {
          label: "Withdrawal rule",
          items: RULES,
          value: type,
          onPick: (picked) => edited({ type: picked }),
        }),
      ),
      type === "none"
        ? null
        : Captioned(
            h,
            "Minimum spending",
            MoneyInput(h, {
              key: "minimum",
              label: "Minimum spending",
              value: minimumSpending,
              onCommit: (minimum) =>
                onEdit(PlanEdit.ChangedFigures({ change: { minimumSpending: minimum } })),
            }),
          ),
    ]),
    sentences.length === 0
      ? null
      : h.div
          .key("sentences")
          .class("grid gap-2")
          .children(
            sentences.map(({ id, parts }) =>
              h.p
                .key(id)
                .class("flex flex-wrap items-center gap-1.5 text-sm")
                .children(
                  parts.map((part) =>
                    Predicate.isString(part)
                      ? h.span.key(part).children(part)
                      : RuleInput(h, { ...part, value: withdrawalRule[part.field], edited }),
                  ),
                ),
            ),
          ),
  ] as const;
};
