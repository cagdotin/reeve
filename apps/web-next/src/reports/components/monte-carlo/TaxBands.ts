import type { Html } from "effect/ui/html";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { TAX_MODELS } from "../../monte-carlo/choices.ts";
import { PlanEdit, sortedBands } from "../../monte-carlo/plan.ts";
import type { Plan } from "../../monte-carlo/plan.ts";
import { AddButton, EntryTable, MoneyInput, PercentInput, RemoveButton } from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";

const COLUMNS = [
  { key: "from", label: "Income from" },
  { key: "rate", label: "Taxed at (%)" },
  { key: "remove", label: "" },
];

const FLAT =
  "Each pot's withdrawals are taxed at its own rate, set on the Investment pots tab; each income stream at the rate set on the Income tab.";

const BANDED =
  "The year's taxable income - each pot's taxable share of its withdrawals plus income - is taxed band by band, in today's money.";

export interface BandRowOptions<M> extends PlanOptions<M> {
  readonly band: Plan["taxBands"][number];
  readonly first: boolean;
}

export const BandRow = <M>(h: Html.H<M>, { band, first, onEdit }: BandRowOptions<M>) => {
  const { id } = band;

  const edited = (change: (typeof PlanEdit.cases.ChangedBand.Type)["change"]) =>
    onEdit(PlanEdit.ChangedBand({ id, change }));

  return h.tr.key(id).children(
    h.td.children(
      first
        ? h.span.class("text-muted-foreground").children("First earnings")
        : MoneyInput(h, {
            key: `${id}:from`,
            label: "Income from",
            value: band.from,
            onCommit: (from) => edited({ from }),
          }),
    ),
    h.td.children(
      PercentInput(h, {
        key: `${id}:rate`,
        label: "Taxed at (%)",
        value: band.rate,
        max: 99,
        onCommit: (rate) => edited({ rate }),
      }),
    ),
    h.td.children(first ? null : RemoveButton(h, "band", onEdit(PlanEdit.RemovedBand({ id })))),
  );
};

export const TaxBands = <M>(h: Html.H<M>, options: PlanOptions<M>) => {
  const { onEdit, plan } = options;
  const flat = plan.taxModel === "flat";

  return h.div.class("grid gap-4").children(
    OutlineToggles(h, {
      key: "tax-model",
      label: "Tax model",
      items: TAX_MODELS,
      value: plan.taxModel,
      onPick: (taxModel) => onEdit(PlanEdit.ChangedFigures({ change: { taxModel } })),
    }),
    h.p.class("text-sm text-muted-foreground").children(flat ? FLAT : BANDED),
    flat
      ? null
      : EntryTable(
          h,
          COLUMNS,
          sortedBands(plan.taxBands).map((band, at) =>
            BandRow(h, { ...options, band, first: at === 0 }),
          ),
        ),
    flat ? null : AddButton(h, "Add band", onEdit(PlanEdit.AddedBand())),
  );
};
