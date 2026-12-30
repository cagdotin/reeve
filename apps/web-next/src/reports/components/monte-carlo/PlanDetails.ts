import {
  MAX_HISTORICAL_BLOCK_LENGTH,
  MAX_SIMULATION_COUNT,
  MIN_HISTORICAL_BLOCK_LENGTH,
  MIN_SIMULATION_COUNT,
  MONTE_CARLO_DEFAULTS,
} from "@reeve/contract/monte-carlo";
import type { Html } from "effect/ui/html";
import { RETURN_MODELS } from "../../monte-carlo/choices.ts";
import { keepsSurplus, PlanEdit } from "../../monte-carlo/plan.ts";
import { pickFrom } from "../pick-from.ts";
import { Captioned, Group, LabeledCheck, NumberInput, OptionalNumberInput } from "./plan-parts.ts";
import type { PlanOptions } from "./plan-parts.ts";

const ABOUT_SURPLUS =
  "Money the plan doesn't spend - such as income beyond your spending - is saved into a Surplus cash pot. Tick the box to treat it as spent and gone instead.";

const PERCENT = 100;

const MOST_INFLATION = 50;

export const PlanDetails = <M>(h: Html.H<M>, { onEdit, plan }: PlanOptions<M>) => {
  const { inflationMean, returnModel } = plan;

  const edited = (change: (typeof PlanEdit.cases.ChangedFigures.Type)["change"]) =>
    onEdit(PlanEdit.ChangedFigures({ change }));

  const inflation =
    returnModel === "normal"
      ? [
          Captioned(
            h,
            "Mean (%)",
            OptionalNumberInput(h, {
              key: "inflation-mean",
              label: "Inflation mean (%)",
              placeholder: "None",
              value: inflationMean,
              scale: PERCENT,
              min: -10,
              max: MOST_INFLATION,
              onCommit: (mean) => edited({ inflationMean: mean }),
            }),
          ),
          Captioned(
            h,
            "Std dev (%)",
            NumberInput(h, {
              key: "inflation-deviation",
              label: "Inflation std dev (%)",
              value: plan.inflationStdDev,
              scale: PERCENT,
              min: 0,
              max: MOST_INFLATION,
              disabled: inflationMean === null,
              onCommit: (inflationStdDev) => edited({ inflationStdDev }),
            }),
          ),
        ]
      : [
          LabeledCheck(h, {
            label: "Adjust spending with inflation",
            checked: inflationMean !== null,
            onToggle: (checked) =>
              edited({ inflationMean: checked ? MONTE_CARLO_DEFAULTS.inflationMean : null }),
          }),
        ];

  return h.div.class("grid gap-5").children(
    Group(h, "Your plan", [
      Captioned(
        h,
        "Your current age",
        NumberInput(h, {
          key: "current-age",
          label: "Your current age",
          value: plan.currentAge,
          min: 0,
          max: 120,
          whole: true,
          onCommit: (currentAge) => edited({ currentAge }),
        }),
      ),
      Captioned(
        h,
        "Pot must last until age",
        NumberInput(h, {
          key: "target-age",
          label: "Pot must last until age",
          value: plan.targetAge,
          min: 1,
          max: 150,
          whole: true,
          onCommit: (targetAge) => edited({ targetAge }),
        }),
      ),
    ]),
    Group(h, "Simulation", [
      Captioned(
        h,
        "Return model",
        pickFrom(h, {
          label: "Return model",
          items: RETURN_MODELS,
          value: returnModel,
          onPick: (picked) => edited({ returnModel: picked }),
        }),
      ),
      Captioned(
        h,
        "Simulations",
        NumberInput(h, {
          key: "simulations",
          label: "Simulations",
          value: plan.simulationCount,
          min: MIN_SIMULATION_COUNT,
          max: MAX_SIMULATION_COUNT,
          whole: true,
          disabled: returnModel === "historical-sequence",
          onCommit: (simulationCount) => edited({ simulationCount }),
        }),
      ),
      returnModel === "historical-block-bootstrap"
        ? Captioned(
            h,
            "Block length (years)",
            NumberInput(h, {
              key: "block-length",
              label: "Block length (years)",
              value: plan.historicalBlockLength,
              min: MIN_HISTORICAL_BLOCK_LENGTH,
              max: MAX_HISTORICAL_BLOCK_LENGTH,
              whole: true,
              onCommit: (historicalBlockLength) => edited({ historicalBlockLength }),
            }),
          )
        : null,
    ]),
    Group(h, "Inflation", inflation),
    Group(h, "Manage surplus", [
      h.p.class("basis-full text-sm text-muted-foreground").children(ABOUT_SURPLUS),
      LabeledCheck(h, {
        label: "Assume any unspent money is spent",
        checked: !keepsSurplus(plan),
        onToggle: (spent) => onEdit(PlanEdit.ToggledSurplus({ keeps: !spent })),
      }),
    ]),
  );
};
