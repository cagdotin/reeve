import type { Html } from "effect/ui/html";
import type { Choice } from "@reeve/ui-next/choice";
import { presetReturns, STRATEGIES } from "../../monte-carlo/choices.ts";
import { PlanEdit } from "../../monte-carlo/plan.ts";
import { pickFrom } from "../pick-from.ts";
import { AddButton, Captioned, EntryTable } from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";
import { PotRow } from "./PotRow.ts";

export interface InvestmentPotsOptions<M> extends PlanOptions<M> {
  readonly accounts: readonly Choice[];
}

export const InvestmentPots = <M>(h: Html.H<M>, options: InvestmentPotsOptions<M>) => {
  const { onEdit, plan } = options;
  const historical = plan.returnModel !== "normal";

  const columns = [
    { key: "name", label: "Pot" },
    { key: "account", label: "Linked account" },
    { key: "balance", label: "Starting balance" },
    { key: "allocation", label: "Allocation" },
    {
      key: "returns",
      label: historical ? "Mix: stocks / bonds / cash (%)" : "Return / volatility (%)",
    },
    { key: "access", label: "Access age" },
    { key: "tax", label: plan.taxModel === "flat" ? "Withdrawal tax (%)" : "Taxable (%)" },
    { key: "fee", label: "Fee (%/yr)" },
    { key: "remove", label: "" },
  ];

  return h.div.class("grid gap-4").children(
    EntryTable(
      h,
      columns,
      plan.pots.map((pot, at) => PotRow(h, { ...options, pot, at })),
    ),
    h.div.class("flex flex-wrap items-end gap-4").children(
      AddButton(h, "Add pot", onEdit(PlanEdit.AddedPot())),
      Captioned(
        h,
        "Withdrawal order",
        pickFrom(h, {
          label: "Withdrawal order",
          items: STRATEGIES,
          value: plan.withdrawalStrategy,
          onPick: (withdrawalStrategy) =>
            onEdit(PlanEdit.ChangedFigures({ change: { withdrawalStrategy } })),
        }),
      ),
    ),
    historical
      ? null
      : h.p
          .class("text-xs text-muted-foreground")
          .children(`Presets fill in illustrative returns: ${presetReturns()}.`),
  );
};
