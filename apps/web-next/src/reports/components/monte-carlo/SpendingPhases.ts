import type { Html } from "effect/ui/html";
import { phaseEnd, phaseLabel, PlanEdit } from "../../monte-carlo/plan.ts";
import type { Plan } from "../../monte-carlo/plan.ts";
import {
  AddButton,
  AgeInput,
  EntryTable,
  MoneyInput,
  NameInput,
  PlanHeading,
  RemoveButton,
} from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";
import { WithdrawalRule } from "./WithdrawalRule.ts";

const COLUMNS = [
  { key: "name", label: "Phase name" },
  { key: "from", label: "From age" },
  { key: "until", label: "Until" },
  { key: "amount", label: "Yearly spending" },
  { key: "remove", label: "" },
];

export interface PhaseRowOptions<M> extends PlanOptions<M> {
  readonly phase: Plan["spendingPhases"][number];
  readonly at: number;
}

export const PhaseRow = <M>(h: Html.H<M>, { at, onEdit, phase, plan }: PhaseRowOptions<M>) => {
  const { id } = phase;
  const label = phaseLabel(phase, at);

  const edited = (change: (typeof PlanEdit.cases.ChangedPhase.Type)["change"]) =>
    onEdit(PlanEdit.ChangedPhase({ id, change }));

  return h.tr.key(id).children(
    h.td.children(
      NameInput(h, {
        key: `${id}:name`,
        label: "Phase name",
        value: phase.name,
        placeholder: `Phase ${at + 1}`,
        onCommit: (name) => edited({ name }),
      }),
    ),
    h.td.children(
      AgeInput(h, {
        key: `${id}:from`,
        label: `${label} from age`,
        placeholder: `Now (${plan.currentAge})`,
        class: "w-24",
        value: phase.fromAge,
        onCommit: (fromAge) => edited({ fromAge }),
      }),
    ),
    h.td.class("text-muted-foreground").children(phaseEnd(plan, id)),
    h.td.children(
      MoneyInput(h, {
        key: `${id}:amount`,
        label: `${label} yearly spending`,
        value: phase.annualWithdrawal,
        onCommit: (annualWithdrawal) => edited({ annualWithdrawal }),
      }),
    ),
    h.td.children(
      plan.spendingPhases.length > 1
        ? RemoveButton(h, label, onEdit(PlanEdit.RemovedPhase({ id })))
        : null,
    ),
  );
};

export const SpendingPhases = <M>(h: Html.H<M>, options: PlanOptions<M>) => {
  const { onEdit, plan } = options;

  return h.div.class("grid gap-5").children(
    h.div
      .key("phases")
      .class("grid gap-2")
      .children(
        PlanHeading(h, "Spending phases"),
        EntryTable(
          h,
          COLUMNS,
          plan.spendingPhases.map((phase, at) => PhaseRow(h, { ...options, phase, at })),
        ),
        AddButton(h, "Add phase", onEdit(PlanEdit.AddedPhase())),
      ),
    ...WithdrawalRule(h, options),
  );
};
