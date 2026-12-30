import type { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { incomeLabel, PlanEdit } from "../../monte-carlo/plan.ts";
import type { Plan } from "../../monte-carlo/plan.ts";
import {
  AddButton,
  AgeRange,
  EntryTable,
  MoneyInput,
  NameInput,
  PercentInput,
  RemoveButton,
} from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";

export interface IncomeRowOptions<M> extends PlanOptions<M> {
  readonly income: Plan["incomeStreams"][number];
  readonly at: number;
}

export const IncomeRow = <M>(h: Html.H<M>, { at, income, onEdit, plan }: IncomeRowOptions<M>) => {
  const { id } = income;
  const label = incomeLabel(income, at);

  const edited = (change: (typeof PlanEdit.cases.ChangedIncome.Type)["change"]) =>
    onEdit(PlanEdit.ChangedIncome({ id, change }));

  const tax =
    plan.taxModel === "flat"
      ? PercentInput(h, {
          key: `${id}:tax`,
          label: `${label} tax rate (%)`,
          value: income.taxRate,
          max: 75,
          onCommit: (taxRate) => edited({ taxRate }),
        })
      : PercentInput(h, {
          key: `${id}:taxable`,
          label: `${label} taxable share (%)`,
          value: income.taxableFraction,
          onCommit: (taxableFraction) => edited({ taxableFraction }),
        });

  return h.tr.key(id).children(
    h.td.children(
      NameInput(h, {
        key: `${id}:name`,
        label: "Income name",
        value: income.name,
        placeholder: `Income ${at + 1}`,
        onCommit: (name) => edited({ name }),
      }),
    ),
    h.td.children(
      AgeRange(h, { id, label, from: income.fromAge, to: income.toAge, onCommit: edited }),
    ),
    h.td.children(
      MoneyInput(h, {
        key: `${id}:amount`,
        label: `${label} yearly amount`,
        value: income.annualAmount,
        onCommit: (annualAmount) => edited({ annualAmount }),
      }),
    ),
    h.td.children(
      Checkbox(h, {
        key: `${id}:inflation`,
        label: `${label} adjusts with inflation`,
        checked: income.adjustsWithInflation,
        onToggle: (adjustsWithInflation) => edited({ adjustsWithInflation }),
      }),
    ),
    h.td.children(tax),
    h.td.children(RemoveButton(h, label, onEdit(PlanEdit.RemovedIncome({ id })))),
  );
};

export const IncomeStreams = <M>(h: Html.H<M>, options: PlanOptions<M>) => {
  const { onEdit, plan } = options;

  const columns = [
    { key: "name", label: "Name" },
    { key: "ages", label: "Ages" },
    { key: "amount", label: "Yearly amount" },
    { key: "inflation", label: "Adjust by inflation" },
    { key: "tax", label: plan.taxModel === "flat" ? "Tax rate (%)" : "Taxable (%)" },
    { key: "remove", label: "" },
  ];

  return h.div.class("grid gap-4").children(
    plan.incomeStreams.length === 0
      ? null
      : EntryTable(
          h,
          columns,
          plan.incomeStreams.map((income, at) => IncomeRow(h, { ...options, income, at })),
        ),
    AddButton(h, "Add income", onEdit(PlanEdit.AddedIncome())),
  );
};
