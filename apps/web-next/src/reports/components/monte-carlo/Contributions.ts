import type { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui-next/checkbox";
import type { Choice } from "@reeve/ui-next/choice";
import { contributionLabel, incomeLabel, PlanEdit, potLabel } from "../../monte-carlo/plan.ts";
import type { Plan } from "../../monte-carlo/plan.ts";
import { pickFrom } from "../pick-from.ts";
import {
  AddButton,
  AgeRange,
  EntryTable,
  MoneyInput,
  NameInput,
  RemoveButton,
} from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";

const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "pot", label: "Into pot" },
  { key: "ages", label: "Ages" },
  { key: "amount", label: "Yearly amount" },
  { key: "inflation", label: "Adjust by inflation" },
  { key: "source", label: "Paid from" },
  { key: "before-tax", label: "Before tax" },
  { key: "remove", label: "" },
];

const OUTSIDE: Choice = { value: "", label: "Outside the plan" };

export interface ContributionRowOptions<M> extends PlanOptions<M> {
  readonly contribution: Plan["contributions"][number];
  readonly at: number;
}

export const ContributionRow = <M>(
  h: Html.H<M>,
  { at, contribution, onEdit, plan }: ContributionRowOptions<M>,
) => {
  const { id, sourceIncomeStreamId } = contribution;
  const label = contributionLabel(contribution, at);

  const edited = (change: (typeof PlanEdit.cases.ChangedContribution.Type)["change"]) =>
    onEdit(PlanEdit.ChangedContribution({ id, change }));

  return h.tr.key(id).children(
    h.td.children(
      NameInput(h, {
        key: `${id}:name`,
        label: "Contribution name",
        value: contribution.name,
        placeholder: `Contribution ${at + 1}`,
        onCommit: (name) => edited({ name }),
      }),
    ),
    h.td.children(
      pickFrom(h, {
        key: `${id}:pot`,
        label: `${label} pot`,
        items: plan.pots.map((pot, index) => ({
          value: pot.id,
          label: potLabel(plan.pots, index),
        })),
        value: contribution.potId,
        onPick: (potId) => edited({ potId }),
      }),
    ),
    h.td.children(
      AgeRange(h, {
        id,
        label,
        from: contribution.fromAge,
        to: contribution.toAge,
        onCommit: edited,
      }),
    ),
    h.td.children(
      MoneyInput(h, {
        key: `${id}:amount`,
        label: `${label} yearly amount`,
        value: contribution.annualAmount,
        onCommit: (annualAmount) => edited({ annualAmount }),
      }),
    ),
    h.td.children(
      Checkbox(h, {
        key: `${id}:inflation`,
        label: `${label} adjusts with inflation`,
        checked: contribution.adjustsWithInflation,
        onToggle: (adjustsWithInflation) => edited({ adjustsWithInflation }),
      }),
    ),
    h.td.children(
      pickFrom(h, {
        key: `${id}:source`,
        label: `${label} paid from`,
        items: [
          OUTSIDE,
          ...plan.incomeStreams.map((income, index) => ({
            value: income.id,
            label: incomeLabel(income, index),
          })),
        ],
        value: sourceIncomeStreamId ?? "",
        onPick: (income) =>
          onEdit(PlanEdit.PickedSource({ id, income: income === "" ? null : income })),
      }),
    ),
    h.td.children(
      Checkbox(h, {
        key: `${id}:before-tax`,
        label: `${label} before tax`,
        checked: contribution.beforeTax,
        disabled: sourceIncomeStreamId === null,
        onToggle: (beforeTax) => edited({ beforeTax }),
      }),
    ),
    h.td.children(RemoveButton(h, label, onEdit(PlanEdit.RemovedContribution({ id })))),
  );
};

export const Contributions = <M>(h: Html.H<M>, options: PlanOptions<M>) => {
  const { onEdit, plan } = options;

  return h.div.class("grid gap-4").children(
    plan.contributions.length === 0
      ? null
      : EntryTable(
          h,
          COLUMNS,
          plan.contributions.map((contribution, at) =>
            ContributionRow(h, { ...options, contribution, at }),
          ),
        ),
    AddButton(h, "Add contribution", onEdit(PlanEdit.AddedContribution())),
  );
};
