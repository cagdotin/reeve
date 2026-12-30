import { isMixIncomplete } from "@reeve/contract/monte-carlo";
import type { Html } from "effect/ui/html";
import type { Choice } from "@reeve/ui-next/choice";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { ALLOCATIONS } from "../../monte-carlo/choices.ts";
import { ownPots, PlanEdit, potLabel } from "../../monte-carlo/plan.ts";
import type { Plan } from "../../monte-carlo/plan.ts";
import { pickFrom } from "../pick-from.ts";
import { AgeInput, MoneyInput, NameInput, PercentInput, RemoveButton } from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";

type Pot = Plan["pots"][number];

export interface PotRowOptions<M> extends PlanOptions<M> {
  readonly pot: Pot;
  readonly at: number;
  readonly accounts: readonly Choice[];
}

type PotChange = (typeof PlanEdit.cases.ChangedPot.Type)["change"];

const SHARES = [
  { field: "allocationStocks", name: "stocks" },
  { field: "allocationBonds", name: "bonds" },
  { field: "allocationCash", name: "cash" },
] as const;

const Returns = <M>(
  h: Html.H<M>,
  options: {
    readonly pot: Pot;
    readonly label: string;
    readonly historical: boolean;
    readonly edited: (change: PotChange) => M;
  },
) => {
  const { edited, historical, label, pot } = options;

  if (historical && pot.allocationPreset === "custom-mix") {
    return h.span.class("flex items-center gap-1").children(
      SHARES.map(({ field, name }) =>
        PercentInput(h, {
          key: `${pot.id}:${field}`,
          label: `${label} ${name} share (%)`,
          value: pot[field],
          class: "w-14",
          onCommit: (share) => edited({ [field]: share }),
        }),
      ),
      isMixIncomplete(pot)
        ? h.span.class("text-xs text-destructive-foreground").children("must total 100%")
        : null,
    );
  }

  if (historical && pot.allocationPreset !== "custom") {
    return h.span.class("text-muted-foreground").children("Historical");
  }

  return h.span.class("flex items-center gap-1").children(
    PercentInput(h, {
      key: `${pot.id}:return`,
      label: `${label} expected return (%)`,
      value: pot.expectedReturnMean,
      min: -50,
      max: 50,
      onCommit: (expectedReturnMean) => edited({ expectedReturnMean, allocationPreset: "custom" }),
    }),
    PercentInput(h, {
      key: `${pot.id}:volatility`,
      label: `${label} volatility (%)`,
      value: pot.returnStdDev,
      onCommit: (returnStdDev) => edited({ returnStdDev, allocationPreset: "custom" }),
    }),
  );
};

const TaxShare = <M>(
  h: Html.H<M>,
  options: {
    readonly pot: Pot;
    readonly label: string;
    readonly flat: boolean;
    readonly edited: (change: PotChange) => M;
  },
) => {
  const { edited, flat, label, pot } = options;

  return flat
    ? PercentInput(h, {
        key: `${pot.id}:tax`,
        label: `${label} withdrawal tax (%)`,
        value: pot.withdrawalTaxRate,
        max: 75,
        onCommit: (withdrawalTaxRate) => edited({ withdrawalTaxRate }),
      })
    : PercentInput(h, {
        key: `${pot.id}:taxable`,
        label: `${label} taxable share (%)`,
        value: pot.taxableFraction,
        onCommit: (taxableFraction) => edited({ taxableFraction }),
      });
};

const UNLINKED: Choice = { value: "", label: "Not linked" };

const SurplusRow = <M>(h: Html.H<M>, pot: Pot, label: string, edited: (change: PotChange) => M) =>
  h.tr.key(pot.id).children(
    h.td.children(h.span.class("text-muted-foreground").children(label)),
    h.td,
    h.td.children(
      MoneyInput(h, {
        key: `${pot.id}:balance`,
        label: `${label} starting balance`,
        value: pot.startingBalance,
        disabled: true,
        onCommit: (startingBalance) => edited({ startingBalance }),
      }),
    ),
    h.td,
    h.td,
    h.td,
    h.td,
    h.td,
    h.td,
  );

export const PotRow = <M>(h: Html.H<M>, { accounts, at, onEdit, plan, pot }: PotRowOptions<M>) => {
  const { id } = pot;
  const label = potLabel(plan.pots, at);
  const edited = (change: PotChange) => onEdit(PlanEdit.ChangedPot({ id, change }));

  if (pot.isSurplus) {
    return SurplusRow(h, pot, label, edited);
  }

  return h.tr.key(id).children(
    h.td.children(
      NameInput(h, {
        key: `${id}:name`,
        label: "Pot name",
        value: pot.name,
        placeholder: label,
        onCommit: (name) => edited({ name }),
      }),
    ),
    h.td.children(
      ChoiceSelect(h, {
        key: `${id}:account`,
        props: {
          label: `${label} linked account`,
          class: "w-40 min-w-28",
          items: [UNLINKED, ...accounts],
          value: pot.accountId ?? "",
        },
        onEmit: { Picked: ({ value }) => edited({ accountId: value === "" ? null : value }) },
      }),
    ),
    h.td.children(
      MoneyInput(h, {
        key: `${id}:balance`,
        label: `${label} starting balance`,
        value: pot.startingBalance,
        disabled: pot.accountId !== null,
        onCommit: (startingBalance) => edited({ startingBalance }),
      }),
    ),
    h.td.children(
      pickFrom(h, {
        key: `${id}:allocation`,
        label: `${label} allocation`,
        class: "w-44",
        items: ALLOCATIONS,
        value: pot.allocationPreset,
        onPick: (preset) => onEdit(PlanEdit.PickedAllocation({ id, preset })),
      }),
    ),
    h.td.children(Returns(h, { pot, label, edited, historical: plan.returnModel !== "normal" })),
    h.td.children(
      AgeInput(h, {
        key: `${id}:access`,
        label: `${label} access age`,
        placeholder: "Now",
        value: pot.accessAge,
        onCommit: (accessAge) => edited({ accessAge }),
      }),
    ),
    h.td.children(TaxShare(h, { pot, label, edited, flat: plan.taxModel === "flat" })),
    h.td.children(
      PercentInput(h, {
        key: `${id}:fee`,
        label: `${label} annual fee (%)`,
        value: pot.annualFeeRate,
        max: 10,
        onCommit: (annualFeeRate) => edited({ annualFeeRate }),
      }),
    ),
    h.td.children(
      ownPots(plan).length > 1 ? RemoveButton(h, label, onEdit(PlanEdit.RemovedPot({ id }))) : null,
    ),
  );
};
