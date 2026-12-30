import { ALLOCATION_PRESETS } from "@reeve/contract/monte-carlo";
import { hundredths } from "../labels.ts";
import type { Plan, RuleChangeMeta } from "./plan.ts";

interface Choice<V extends string> {
  readonly value: V;
  readonly label: string;
}

export type PlanTab = "plan" | "pots" | "income" | "contributions" | "withdrawals" | "tax";

export const TABS: readonly Choice<PlanTab>[] = [
  { value: "plan", label: "Plan details" },
  { value: "pots", label: "Investment pots" },
  { value: "income", label: "Income" },
  { value: "contributions", label: "Contributions" },
  { value: "withdrawals", label: "Spending" },
  { value: "tax", label: "Tax" },
];

export const TAB_HELP: Readonly<Record<PlanTab, string>> = {
  plan: "Who this plan is for and how the simulation generates market returns.",
  pots: "The invested accounts your plan draws from - each with its own balance, allocation, and return assumptions. Link a pot to an account to start from its balance.",
  income:
    "Money you receive each year without drawing on your pots, in today's money - a state pension, an annuity, rental or part-time work. It pays for spending first; the pots fund the rest.",
  contributions:
    "Money you add to your pots each year, in today's money - paid from one of your income streams, or from outside the plan.",
  withdrawals:
    "How much you take out each year, and optional rules that adjust it as markets move.",
  tax: "How withdrawals are taxed - your spending is what you keep after tax.",
};

export const RETURN_MODELS: readonly Choice<Plan["returnModel"]>[] = [
  { value: "normal", label: "Random (normal distribution)" },
  { value: "historical-bootstrap", label: "Historical returns, shuffled" },
  { value: "historical-block-bootstrap", label: "Historical returns, in blocks" },
  { value: "historical-sequence", label: "Historical sequences (replay)" },
];

export const ALLOCATIONS: readonly Choice<Plan["pots"][number]["allocationPreset"]>[] = [
  { value: "equity-100", label: "100% stocks" },
  { value: "equity-80", label: "80% stocks / 20% bonds" },
  { value: "equity-60", label: "60% stocks / 40% bonds" },
  { value: "equity-40", label: "40% stocks / 60% bonds" },
  { value: "cash", label: "Cash" },
  { value: "custom-mix", label: "Custom mix" },
  { value: "custom", label: "Custom return" },
];

const inPercent = (fraction: number) => `${hundredths(fraction * 100)}%`;

export const presetReturns = (): string =>
  Object.entries(ALLOCATION_PRESETS)
    .map(([preset, { mean, stdDev }]) => {
      const label = ALLOCATIONS.find(({ value }) => value === preset)?.label ?? preset;

      return `${label} ${inPercent(mean)} ± ${inPercent(stdDev)}`;
    })
    .join(", ");

export const STRATEGIES: readonly Choice<Plan["withdrawalStrategy"]>[] = [
  { value: "proportional", label: "Split proportionally across pots" },
  { value: "sequential", label: "Drain pots in order" },
  { value: "best-performer", label: "Spend from the best performer first" },
  { value: "target-mix", label: "Keep pots at their target mix" },
];

type RuleType = Plan["withdrawalRule"]["type"];

export const RULES: readonly Choice<RuleType>[] = [
  { value: "none", label: "None (fixed withdrawals)" },
  { value: "guardrails", label: "Guardrails (Guyton-Klinger)" },
  { value: "ratcheting", label: "Ratcheting (Kitces)" },
  { value: "floor-ceiling", label: "Floor & ceiling (Bengen)" },
  { value: "boundaries", label: "Boundaries" },
];

export interface RuleField {
  readonly field: Exclude<keyof RuleChangeMeta, "type">;
  readonly label: string;
  readonly unit: "percent" | "times" | "years";
}

const percent = (field: RuleField["field"], label: string): RuleField => ({
  field,
  label,
  unit: "percent",
});

export interface RuleSentence {
  readonly id: string;
  readonly parts: readonly (string | RuleField)[];
}

export const RULE_SENTENCES: Readonly<Record<RuleType, readonly RuleSentence[]>> = {
  none: [],
  guardrails: [
    {
      id: "preservation",
      parts: [
        "Capital preservation rule: If the withdrawal rate rises more than",
        percent("preservationTriggerPct", "Capital preservation trigger (%)"),
        "% above the planned rate, cut withdrawals by",
        percent("preservationCutPct", "Capital preservation cut (%)"),
        "%.",
      ],
    },
    {
      id: "prosperity",
      parts: [
        "Prosperity rule: If the withdrawal rate falls more than",
        percent("prosperityTriggerPct", "Prosperity trigger (%)"),
        "% below the planned rate, raise withdrawals by",
        percent("prosperityIncreasePct", "Prosperity raise (%)"),
        "%.",
      ],
    },
  ],
  ratcheting: [
    {
      id: "ratchet",
      parts: [
        "If the accessible balance stays above",
        { field: "balanceThresholdMultiple", label: "Balance threshold multiple", unit: "times" },
        "times its starting level for",
        { field: "consecutiveYears", label: "Years in a row", unit: "years" },
        "years in a row, raise withdrawals by",
        percent("ratchetIncreasePct", "Ratchet raise (%)"),
        "%.",
      ],
    },
  ],
  "floor-ceiling": [
    {
      id: "limits",
      parts: [
        "Each year, withdraw the starting rate's share of the current accessible balance, but never more than",
        percent("ceilingPct", "Ceiling above planned amount (%)"),
        "% above or",
        percent("floorPct", "Floor below planned amount (%)"),
        "% below the planned amount.",
      ],
    },
  ],
  boundaries: [
    {
      id: "upper",
      parts: [
        "If the withdrawal rate rises above",
        percent("upperRateThreshold", "Upper withdrawal rate threshold (%)"),
        "%, cut withdrawals by",
        percent("upperCutPct", "Cut when above the upper threshold (%)"),
        "%.",
      ],
    },
    {
      id: "lower",
      parts: [
        "If the withdrawal rate falls below",
        percent("lowerRateThreshold", "Lower withdrawal rate threshold (%)"),
        "%, raise withdrawals by",
        percent("lowerIncreasePct", "Raise when below the lower threshold (%)"),
        "%.",
      ],
    },
  ],
};

export const TAX_MODELS: readonly Choice<Plan["taxModel"]>[] = [
  { value: "flat", label: "Flat rate per pot" },
  { value: "bands", label: "Tax bands (progressive)" },
];
