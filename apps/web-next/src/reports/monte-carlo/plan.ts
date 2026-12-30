import {
  createMonteCarloContribution,
  createMonteCarloIncomeStream,
  createMonteCarloPot,
  createMonteCarloSpendingPhase,
  createMonteCarloSurplusPot,
  createMonteCarloTaxBand,
  getAllocationChange,
  getMonteCarloPotLabel,
  sortMonteCarloSpendingPhases,
} from "@reeve/contract/monte-carlo";
import type { MonteCarloConfig, MonteCarloTranslate } from "@reeve/contract/monte-carlo";
import { Schema, Struct } from "effect";
import { UiSchema } from "effect/ui";
import { MonteCarloSettings } from "../settings.ts";

export type Plan = MonteCarloConfig;

const {
  contributions: Contributions,
  incomeStreams: IncomeStreams,
  pots: Pots,
  spendingPhases: SpendingPhases,
  taxBands: TaxBands,
  withdrawalRule: WithdrawalRule,
  ...figures
} = MonteCarloSettings.fields;

const PotFields = Pots.schema.value.fields;

const named = { id: Schema.String };

const PlanFigures = Schema.Struct(figures);

const PotChange = Schema.Struct(Struct.omit(PotFields, ["id", "investmentPhases"]));

const IncomeChange = Schema.Struct(Struct.omit(IncomeStreams.schema.value.fields, ["id"]));

const ContributionChange = Schema.Struct(Struct.omit(Contributions.schema.value.fields, ["id"]));

const PhaseChange = Schema.Struct(Struct.omit(SpendingPhases.schema.value.fields, ["id"]));

const BandChange = Schema.Struct(Struct.omit(TaxBands.schema.value.fields, ["id"]));

const RuleChange = Schema.Struct({
  ...WithdrawalRule.schema.fields,
  type: Schema.optionalKey(WithdrawalRule.schema.fields.type),
});

export type RuleChangeMeta = typeof RuleChange.Type;

export const PlanEdit = UiSchema.TaggedEnum({
  ChangedFigures: { change: PlanFigures },
  ToggledSurplus: { keeps: Schema.Boolean },
  AddedPot: {},
  ChangedPot: { ...named, change: PotChange },
  PickedAllocation: { ...named, preset: PotFields.allocationPreset.schema },
  RemovedPot: named,
  AddedIncome: {},
  ChangedIncome: { ...named, change: IncomeChange },
  RemovedIncome: named,
  AddedContribution: {},
  ChangedContribution: { ...named, change: ContributionChange },
  PickedSource: { ...named, income: Schema.NullOr(Schema.String) },
  RemovedContribution: named,
  AddedPhase: {},
  ChangedPhase: { ...named, change: PhaseChange },
  RemovedPhase: named,
  ChangedRule: { change: RuleChange },
  AddedBand: {},
  ChangedBand: { ...named, change: BandChange },
  RemovedBand: named,
});

export type PlanEditValue = typeof PlanEdit.Type;

export type PlanChange = Partial<Plan>;

interface Entry {
  readonly id: string;
}

const freshId = (kind: string, entries: readonly Entry[]): string => {
  const taken = new Set(entries.map(({ id }) => id));
  const numbers = Array.from({ length: entries.length + 1 }, (_, index) => index + 1);
  const free = numbers.find((number) => !taken.has(`${kind}-${number}`)) ?? numbers.length;

  return `${kind}-${free}`;
};

const changed = <E extends Entry>(entries: readonly E[], id: string, change: (entry: E) => E) =>
  entries.map((entry) => (entry.id === id ? change(entry) : entry));

const without = <E extends Entry>(entries: readonly E[], id: string) =>
  entries.filter((entry) => entry.id !== id);

const withoutPots = ({ contributions, pots }: Plan, gone: readonly string[]): PlanChange => ({
  pots: pots.filter(({ id }) => !gone.includes(id)),
  contributions: contributions.filter(({ potId }) => !gone.includes(potId)),
});

const withoutSurplus = (plan: Plan): PlanChange => {
  const surplus = plan.pots.flatMap(({ id, isSurplus }) => (isSurplus ? [id] : []));
  const kept = withoutPots(plan, surplus);

  return kept.pots?.length === 0
    ? { ...kept, pots: [createMonteCarloPot(freshId("pot", plan.pots))] }
    : kept;
};

const withSurplus = ({ pots }: Plan): PlanChange =>
  pots.some(({ isSurplus }) => isSurplus)
    ? {}
    : { pots: [createMonteCarloSurplusPot(freshId("surplus-pot", pots)), ...pots] };

const YEARS_TO_NEXT_PHASE = 10;

const nextPhaseAge = ({ currentAge, spendingPhases }: Plan) => {
  const last = sortMonteCarloSpendingPhases(spendingPhases).at(-1)?.fromAge ?? currentAge;

  return Math.max(currentAge, last) + YEARS_TO_NEXT_PHASE;
};

export const sortedBands = (bands: Plan["taxBands"]) => bands.toSorted((a, b) => a.from - b.from);

const NEXT_BAND = 5_000_000;

export const editPlan = (plan: Plan, edit: PlanEditValue): PlanChange => {
  const { contributions, incomeStreams, pots, spendingPhases, taxBands, withdrawalRule } = plan;

  return PlanEdit.match(edit, {
    ChangedFigures: ({ change }) => change,
    ToggledSurplus: ({ keeps }) => (keeps ? withSurplus(plan) : withoutSurplus(plan)),
    AddedPot: () => ({ pots: [...pots, createMonteCarloPot(freshId("pot", pots))] }),
    ChangedPot: ({ change, id }) => ({
      pots: changed(pots, id, (pot) => ({ ...pot, ...change })),
    }),
    PickedAllocation: ({ id, preset }) => ({
      pots: changed(pots, id, (pot) => ({ ...pot, ...getAllocationChange(preset, pot) })),
    }),
    RemovedPot: ({ id }) => withoutPots(plan, [id]),
    AddedIncome: () => ({
      incomeStreams: [
        ...incomeStreams,
        createMonteCarloIncomeStream(freshId("income", incomeStreams)),
      ],
    }),
    ChangedIncome: ({ change, id }) => ({
      incomeStreams: changed(incomeStreams, id, (income) => ({ ...income, ...change })),
    }),
    RemovedIncome: ({ id }) => ({
      incomeStreams: without(incomeStreams, id),
      contributions: contributions.map((contribution) =>
        contribution.sourceIncomeStreamId === id
          ? { ...contribution, sourceIncomeStreamId: null, beforeTax: false }
          : contribution,
      ),
    }),
    AddedContribution: () => {
      const pot = pots.find(({ isSurplus }) => !isSurplus) ?? pots[0];

      return pot === undefined
        ? {}
        : {
            contributions: [
              ...contributions,
              createMonteCarloContribution(freshId("contribution", contributions), pot.id),
            ],
          };
    },
    ChangedContribution: ({ change, id }) => ({
      contributions: changed(contributions, id, (each) => ({ ...each, ...change })),
    }),
    PickedSource: ({ id, income }) => ({
      contributions: changed(contributions, id, (each) => ({
        ...each,
        sourceIncomeStreamId: income,
        beforeTax: income !== null && each.beforeTax,
      })),
    }),
    RemovedContribution: ({ id }) => ({ contributions: without(contributions, id) }),
    AddedPhase: () => ({
      spendingPhases: [
        ...spendingPhases,
        createMonteCarloSpendingPhase(freshId("phase", spendingPhases), nextPhaseAge(plan)),
      ],
    }),
    ChangedPhase: ({ change, id }) => ({
      spendingPhases: changed(spendingPhases, id, (phase) => ({ ...phase, ...change })),
    }),
    RemovedPhase: ({ id }) => ({ spendingPhases: without(spendingPhases, id) }),
    ChangedRule: ({ change }) => ({ withdrawalRule: { ...withdrawalRule, ...change } }),
    AddedBand: () => ({
      taxBands: [
        ...taxBands,
        createMonteCarloTaxBand(
          freshId("band", taxBands),
          (sortedBands(taxBands).at(-1)?.from ?? 0) + NEXT_BAND,
        ),
      ],
    }),
    ChangedBand: ({ change, id }) => ({
      taxBands: changed(taxBands, id, (band) => ({ ...band, ...change })),
    }),
    RemovedBand: ({ id }) => ({ taxBands: without(taxBands, id) }),
  });
};

export const words: MonteCarloTranslate = (text, options) =>
  text.replace("{{number}}", String(options?.number));

export const potLabel = (pots: Plan["pots"], index: number): string =>
  getMonteCarloPotLabel(pots, index, words);

const labelOf = (kind: string) => (entry: { readonly name: string }, index: number) =>
  entry.name === "" ? `${kind} ${index + 1}` : entry.name;

export const incomeLabel = labelOf("Income");

export const contributionLabel = labelOf("Contribution");

export const phaseLabel = labelOf("Phase");

export const ownPots = ({ pots }: Plan) => pots.filter(({ isSurplus }) => !isSurplus);

export const keepsSurplus = ({ pots }: Plan) => pots.some(({ isSurplus }) => isSurplus);

export const phaseEnd = ({ spendingPhases }: Plan, id: string): string => {
  const sorted = sortMonteCarloSpendingPhases(spendingPhases);
  const next = sorted[sorted.findIndex((phase) => phase.id === id) + 1]?.fromAge ?? null;

  return next === null ? "Onwards" : `Age ${next - 1}`;
};

export const withBalances = (pots: Plan["pots"], simulated: Plan["pots"] | null): Plan["pots"] => {
  const balances = new Map(simulated?.map(({ id, startingBalance }) => [id, startingBalance]));

  return pots.map((pot) => ({
    ...pot,
    startingBalance:
      pot.accountId === null ? pot.startingBalance : (balances.get(pot.id) ?? pot.startingBalance),
  }));
};
