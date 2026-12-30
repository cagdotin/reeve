import { HISTORICAL_ANNUAL_RETURNS } from "./monte-carlo-history.ts";
import type { HistoricalAnnualReturn } from "./monte-carlo-history.ts";

const MAX_SAFE_NUMBER = 2 ** 51 - 1;

export type MonteCarloAllocationPreset =
  | "equity-100"
  | "equity-80"
  | "equity-60"
  | "equity-40"
  | "cash"
  | "custom-mix"
  | "custom";

export type MonteCarloWithdrawalStrategy =
  | "proportional"
  | "sequential"
  | "best-performer"
  | "target-mix";

export type MonteCarloReturnModel =
  | "normal"
  | "historical-bootstrap"
  | "historical-block-bootstrap"
  | "historical-sequence";

export type MonteCarloWithdrawalRuleType =
  | "none"
  | "guardrails"
  | "ratcheting"
  | "floor-ceiling"
  | "boundaries";

export interface MonteCarloWithdrawalRuleMeta {
  type: MonteCarloWithdrawalRuleType;
  prosperityTriggerPct?: number;
  prosperityIncreasePct?: number;
  preservationTriggerPct?: number;
  preservationCutPct?: number;
  balanceThresholdMultiple?: number;
  consecutiveYears?: number;
  ratchetIncreasePct?: number;
  floorPct?: number;
  ceilingPct?: number;
  upperRateThreshold?: number;
  upperCutPct?: number;
  lowerRateThreshold?: number;
  lowerIncreasePct?: number;
}

export interface MonteCarloSpendingPhaseMeta {
  id: string;
  name?: string;
  fromAge?: number | null;
  annualWithdrawal?: number;
}

export type MonteCarloInvestmentTransition = "at-once" | "gradual";

export interface MonteCarloInvestmentPhaseMeta {
  id: string;
  fromAge?: number;
  transition?: MonteCarloInvestmentTransition;
  allocationPreset?: MonteCarloAllocationPreset;
  allocationStocks?: number;
  allocationBonds?: number;
  allocationCash?: number;
  expectedReturnMean?: number;
  returnStdDev?: number;
  annualFeeFixed?: number;
  feeAdjustsWithInflation?: boolean;
  annualFeeRate?: number;
}

export interface MonteCarloPotMeta {
  id: string;
  name?: string;
  startingBalance?: number;
  allocationPreset?: MonteCarloAllocationPreset;
  allocationStocks?: number;
  allocationBonds?: number;
  allocationCash?: number;
  expectedReturnMean?: number;
  returnStdDev?: number;
  accessAge?: number | null;
  accountId?: string | null;
  withdrawalTaxRate?: number;
  taxableFraction?: number;
  annualFeeFixed?: number;
  feeAdjustsWithInflation?: boolean;
  annualFeeRate?: number;
  isSurplus?: boolean;
  investmentPhases?: readonly MonteCarloInvestmentPhaseMeta[];
}

export interface MonteCarloContributionMeta {
  id: string;
  name?: string;
  potId?: string;
  fromAge?: number | null;
  toAge?: number | null;
  annualAmount?: number;
  adjustsWithInflation?: boolean;
  sourceIncomeStreamId?: string | null;
  beforeTax?: boolean;
}

export interface MonteCarloIncomeStreamMeta {
  id: string;
  name?: string;
  fromAge?: number | null;
  toAge?: number | null;
  annualAmount?: number;
  adjustsWithInflation?: boolean;
  taxRate?: number;
  taxableFraction?: number;
}

export type MonteCarloTaxModel = "flat" | "bands";

export interface MonteCarloTaxBandMeta {
  id: string;
  from?: number;
  rate?: number;
}

export interface MonteCarloMeta {
  name?: string;
  pots?: readonly MonteCarloPotMeta[];
  withdrawalStrategy?: MonteCarloWithdrawalStrategy;
  returnModel?: MonteCarloReturnModel;
  withdrawalRule?: MonteCarloWithdrawalRuleMeta;
  minimumSpending?: number;
  spendingPhases?: readonly MonteCarloSpendingPhaseMeta[];
  contributions?: readonly MonteCarloContributionMeta[];
  incomeStreams?: readonly MonteCarloIncomeStreamMeta[];
  inflationMean?: number | null;
  inflationStdDev?: number;
  taxModel?: MonteCarloTaxModel;
  taxBands?: readonly MonteCarloTaxBandMeta[];
  currentAge?: number;
  targetAge?: number;
  simulationCount?: number;
  historicalBlockLength?: number;
}

const itemAt = <A>(items: ArrayLike<A>, index: number): A => {
  const item = items[index];

  if (item === undefined) {
    throw new RangeError(`Monte Carlo read index ${index} of ${items.length} items`);
  }

  return item;
};

const zeros = (length: number): number[] => Array.from({ length }, () => 0);

export const HISTORICAL_YEARS = {
  first: itemAt(HISTORICAL_ANNUAL_RETURNS, 0).year,
  last: itemAt(HISTORICAL_ANNUAL_RETURNS, HISTORICAL_ANNUAL_RETURNS.length - 1).year,
};

export const ALLOCATION_PRESETS: Record<
  Exclude<MonteCarloAllocationPreset, "custom" | "custom-mix">,
  { mean: number; stdDev: number }
> = {
  "equity-100": { mean: 0.07, stdDev: 0.15 },
  "equity-80": { mean: 0.065, stdDev: 0.12 },
  "equity-60": { mean: 0.06, stdDev: 0.1 },
  "equity-40": { mean: 0.05, stdDev: 0.075 },
  cash: { mean: 0.03, stdDev: 0.015 },
};

export interface MonteCarloAssetWeights {
  stocks: number;
  bonds: number;
  cash: number;
}

const PRESET_ASSET_WEIGHTS: Record<
  Exclude<MonteCarloAllocationPreset, "custom" | "custom-mix">,
  MonteCarloAssetWeights
> = {
  "equity-100": { stocks: 1, bonds: 0, cash: 0 },
  "equity-80": { stocks: 0.8, bonds: 0.2, cash: 0 },
  "equity-60": { stocks: 0.6, bonds: 0.4, cash: 0 },
  "equity-40": { stocks: 0.4, bonds: 0.6, cash: 0 },
  cash: { stocks: 0, bonds: 0, cash: 1 },
};

const positiveShare = (share: number) => (Number.isFinite(share) && share > 0 ? share : 0);

export const getPotAssetWeights = (
  pot: Pick<
    MonteCarloPot,
    "allocationPreset" | "allocationStocks" | "allocationBonds" | "allocationCash"
  >,
): MonteCarloAssetWeights | null => {
  if (pot.allocationPreset === "custom") {
    return null;
  }

  if (pot.allocationPreset === "custom-mix") {
    const stocks = positiveShare(pot.allocationStocks);
    const bonds = positiveShare(pot.allocationBonds);
    const cash = positiveShare(pot.allocationCash);
    const total = stocks + bonds + cash;

    if (Math.abs(total - 1) >= 1e-9) {
      return null;
    }

    return { stocks: stocks / total, bonds: bonds / total, cash: cash / total };
  }

  return PRESET_ASSET_WEIGHTS[pot.allocationPreset];
};

const historicalPresetStatsCache = new Map<
  Exclude<MonteCarloAllocationPreset, "custom" | "custom-mix">,
  { mean: number; stdDev: number }
>();

export const getHistoricalMixStats = (
  weights: MonteCarloAssetWeights,
  history: HistoricalAnnualReturn[] = HISTORICAL_ANNUAL_RETURNS,
) => {
  const blended = history.map(
    (year) => weights.stocks * year.stocks + weights.bonds * year.bonds + weights.cash * year.cash,
  );

  const mean = blended.reduce((sum, value) => sum + value, 0) / blended.length;

  const variance =
    blended.length > 1
      ? blended.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (blended.length - 1)
      : 0;

  return { mean, stdDev: Math.sqrt(variance) };
};

export const getHistoricalPresetStats = (
  preset: Exclude<MonteCarloAllocationPreset, "custom" | "custom-mix">,
  history: HistoricalAnnualReturn[] = HISTORICAL_ANNUAL_RETURNS,
): { mean: number; stdDev: number } => {
  const isDefaultHistory = history === HISTORICAL_ANNUAL_RETURNS;

  if (isDefaultHistory) {
    const cached = historicalPresetStatsCache.get(preset);

    if (cached !== undefined) {
      return cached;
    }
  }

  const stats = getHistoricalMixStats(PRESET_ASSET_WEIGHTS[preset], history);

  if (isDefaultHistory) {
    historicalPresetStatsCache.set(preset, stats);
  }

  return stats;
};

export const getMixShareTotal = (
  fields: Pick<
    MonteCarloInvestmentFields,
    "allocationStocks" | "allocationBonds" | "allocationCash"
  >,
): number =>
  positiveShare(fields.allocationStocks) +
  positiveShare(fields.allocationBonds) +
  positiveShare(fields.allocationCash);

export const isMixIncomplete = (
  fields: Pick<
    MonteCarloInvestmentFields,
    "allocationPreset" | "allocationStocks" | "allocationBonds" | "allocationCash"
  >,
): boolean =>
  fields.allocationPreset === "custom-mix" && Math.abs(getMixShareTotal(fields) - 1) >= 1e-9;

export const getAllocationChange = (
  preset: MonteCarloAllocationPreset,
  current: MonteCarloInvestmentFields,
): Partial<MonteCarloInvestmentFields> => {
  if (preset === "custom") {
    return { allocationPreset: preset };
  }

  if (preset === "custom-mix") {
    const presetWeights =
      current.allocationPreset === "custom-mix" ? null : getPotAssetWeights(current);

    return {
      allocationPreset: preset,
      ...(presetWeights !== null && {
        allocationStocks: presetWeights.stocks,
        allocationBonds: presetWeights.bonds,
        allocationCash: presetWeights.cash,
      }),
    };
  }

  return {
    allocationPreset: preset,
    expectedReturnMean: ALLOCATION_PRESETS[preset].mean,
    returnStdDev: ALLOCATION_PRESETS[preset].stdDev,
  };
};

export interface MonteCarloPotInvestment {
  weights: MonteCarloAssetWeights | null;
  mean: number;
  stdDev: number;
  feeRate: number;
  feeFixed: number;
  feeAdjusts: boolean;
}

const getInvestment = (fields: MonteCarloInvestmentFields): MonteCarloPotInvestment => ({
  weights: getPotAssetWeights(fields),
  mean: fields.expectedReturnMean,
  stdDev: Math.max(0, fields.returnStdDev),
  feeRate: clamp(fields.annualFeeRate ?? 0, 0, MAX_ANNUAL_FEE_RATE),
  feeFixed: clamp(fields.annualFeeFixed ?? 0, 0, MAX_AMOUNT),
  feeAdjusts: fields.feeAdjustsWithInflation ?? false,
});

const lerp = (from: number, to: number, fraction: number) => from + (to - from) * fraction;

const lerpInvestment = (
  from: MonteCarloPotInvestment,
  to: MonteCarloPotInvestment,
  fraction: number,
): MonteCarloPotInvestment => ({
  weights:
    from.weights !== null && to.weights !== null
      ? {
          stocks: lerp(from.weights.stocks, to.weights.stocks, fraction),
          bonds: lerp(from.weights.bonds, to.weights.bonds, fraction),
          cash: lerp(from.weights.cash, to.weights.cash, fraction),
        }
      : null,
  mean: lerp(from.mean, to.mean, fraction),
  stdDev: lerp(from.stdDev, to.stdDev, fraction),
  feeRate: lerp(from.feeRate, to.feeRate, fraction),
  feeFixed: lerp(from.feeFixed, to.feeFixed, fraction),
  feeAdjusts: from.feeAdjusts,
});

export const resolveInvestmentPhases = (
  pot: Pick<MonteCarloPot, "investmentPhases">,
  currentAge: number,
): MonteCarloInvestmentPhase[] =>
  pot.investmentPhases
    .filter((phase) => Number.isFinite(phase.fromAge) && phase.fromAge > currentAge)
    .toSorted((phaseA, phaseB) => phaseA.fromAge - phaseB.fromAge);

export const getPotInvestmentAtAge = (
  pot: MonteCarloPot,
  currentAge: number,
  age: number,
): MonteCarloPotInvestment => {
  const reached = pot.investmentPhases
    .filter((phase) => Number.isFinite(phase.fromAge) && phase.fromAge <= currentAge)
    .toSorted((phaseA, phaseB) => phaseA.fromAge - phaseB.fromAge);

  const base: MonteCarloInvestmentFields = reached.at(-1) ?? pot;
  const phases = resolveInvestmentPhases(pot, currentAge);

  let activeIndex = -1;

  for (let index = 0; index < phases.length; index += 1) {
    if (itemAt(phases, index).fromAge <= age) {
      activeIndex = index;
    } else {
      break;
    }
  }

  const active = getInvestment(activeIndex < 0 ? base : itemAt(phases, activeIndex));
  const activeStart = activeIndex < 0 ? currentAge : itemAt(phases, activeIndex).fromAge;
  const next = phases[activeIndex + 1];

  if (next === undefined || next.transition !== "gradual" || next.fromAge <= activeStart) {
    return active;
  }

  const fraction = clamp((age - activeStart) / (next.fromAge - activeStart), 0, 1);

  return lerpInvestment(active, getInvestment(next), fraction);
};

export const MAX_AMOUNT = 100_000_000_000_000;

export const MAX_FORMATTABLE_AMOUNT = MAX_SAFE_NUMBER;

export const MIN_SIMULATION_COUNT = 1000;

export const MAX_SIMULATION_COUNT = 10_000;

export const MIN_HISTORICAL_BLOCK_LENGTH = 1;

export const MAX_HISTORICAL_BLOCK_LENGTH = 30;

export const DEFAULT_HISTORICAL_BLOCK_LENGTH = 10;

export const MIN_HORIZON_YEARS = 1;

export const MAX_HORIZON_YEARS = 100;

export const MAX_WITHDRAWAL_TAX_RATE = 0.75;

export const MAX_TAX_BAND_RATE = 0.99;

export const MAX_ANNUAL_FEE_RATE = 0.1;

const DEFAULT_SIMULATION_SEED = 1234;

export interface MonteCarloSpendingPhase {
  id: string;
  name: string;
  fromAge: number | null;
  annualWithdrawal: number;
}

export const createMonteCarloSpendingPhase = (
  id: string,
  fromAge: number | null = null,
): MonteCarloSpendingPhase => ({
  id,
  name: "",
  fromAge,
  annualWithdrawal: 2_000_000,
});

export const sortMonteCarloSpendingPhases = (
  phases: MonteCarloSpendingPhase[],
): MonteCarloSpendingPhase[] =>
  phases.toSorted(
    (phaseA, phaseB) => (phaseA.fromAge ?? -Infinity) - (phaseB.fromAge ?? -Infinity),
  );

export const resolveSpendingPhases = (
  phases: MonteCarloSpendingPhase[],
): MonteCarloSpendingPhase[] =>
  phases.length ? sortMonteCarloSpendingPhases(phases) : [createMonteCarloSpendingPhase("phase-1")];

export const getActiveSpendingPhase = (
  resolvedPhases: MonteCarloSpendingPhase[],
  age: number,
): MonteCarloSpendingPhase => {
  let active = itemAt(resolvedPhases, 0);

  for (const phase of resolvedPhases) {
    if (phase.fromAge === null || phase.fromAge <= age) {
      active = phase;
    } else {
      break;
    }
  }

  return active;
};

export interface MonteCarloContribution {
  id: string;
  name: string;
  potId: string;
  fromAge: number | null;
  toAge: number | null;
  annualAmount: number;
  adjustsWithInflation: boolean;
  sourceIncomeStreamId: string | null;
  beforeTax: boolean;
}

export const createMonteCarloContribution = (
  id: string,
  potId: string,
): MonteCarloContribution => ({
  id,
  name: "",
  potId,
  fromAge: null,
  toAge: null,
  annualAmount: 1_000_000,
  adjustsWithInflation: true,
  sourceIncomeStreamId: null,
  beforeTax: false,
});

export interface MonteCarloIncomeStream {
  id: string;
  name: string;
  fromAge: number | null;
  toAge: number | null;
  annualAmount: number;
  adjustsWithInflation: boolean;
  taxRate: number;
  taxableFraction: number;
}

export const createMonteCarloIncomeStream = (id: string): MonteCarloIncomeStream => ({
  id,
  name: "",
  fromAge: null,
  toAge: null,
  annualAmount: 1_000_000,
  adjustsWithInflation: true,
  taxRate: 0,
  taxableFraction: 1,
});

export type MonteCarloInvestmentFields = Pick<
  MonteCarloPot,
  | "allocationPreset"
  | "allocationStocks"
  | "allocationBonds"
  | "allocationCash"
  | "expectedReturnMean"
  | "returnStdDev"
  | "annualFeeFixed"
  | "feeAdjustsWithInflation"
  | "annualFeeRate"
>;

export type MonteCarloInvestmentPhase = MonteCarloInvestmentFields & {
  id: string;
  fromAge: number;
  transition: MonteCarloInvestmentTransition;
};

export interface MonteCarloPot {
  id: string;
  name: string;
  startingBalance: number;
  allocationPreset: MonteCarloAllocationPreset;
  allocationStocks: number;
  allocationBonds: number;
  allocationCash: number;
  expectedReturnMean: number;
  returnStdDev: number;
  accessAge: number | null;
  accountId: string | null;
  withdrawalTaxRate: number;
  taxableFraction: number;
  annualFeeFixed: number;
  feeAdjustsWithInflation: boolean;
  annualFeeRate: number;
  isSurplus: boolean;
  investmentPhases: MonteCarloInvestmentPhase[];
}

const pickInvestmentFields = (source: MonteCarloInvestmentFields): MonteCarloInvestmentFields => ({
  allocationPreset: source.allocationPreset,
  allocationStocks: source.allocationStocks,
  allocationBonds: source.allocationBonds,
  allocationCash: source.allocationCash,
  expectedReturnMean: source.expectedReturnMean,
  returnStdDev: source.returnStdDev,
  annualFeeFixed: source.annualFeeFixed,
  feeAdjustsWithInflation: source.feeAdjustsWithInflation,
  annualFeeRate: source.annualFeeRate,
});

export const createMonteCarloInvestmentPhase = (
  id: string,
  source: MonteCarloInvestmentFields,
  fromAge: number,
): MonteCarloInvestmentPhase => ({
  ...pickInvestmentFields(source),
  id,
  fromAge,
  transition: "at-once",
});

export const createMonteCarloPot = (id: string): MonteCarloPot => ({
  id,
  name: "",
  startingBalance: 50_000_000,
  allocationPreset: "equity-60",
  allocationStocks: PRESET_ASSET_WEIGHTS["equity-60"].stocks,
  allocationBonds: PRESET_ASSET_WEIGHTS["equity-60"].bonds,
  allocationCash: PRESET_ASSET_WEIGHTS["equity-60"].cash,
  expectedReturnMean: ALLOCATION_PRESETS["equity-60"].mean,
  returnStdDev: ALLOCATION_PRESETS["equity-60"].stdDev,
  accessAge: null,
  accountId: null,
  withdrawalTaxRate: 0,
  taxableFraction: 1,
  annualFeeFixed: 0,
  feeAdjustsWithInflation: false,
  annualFeeRate: 0,
  isSurplus: false,
  investmentPhases: [],
});

export const createMonteCarloSurplusPot = (id: string): MonteCarloPot => ({
  ...createMonteCarloPot(id),
  startingBalance: 0,
  allocationPreset: "cash",
  allocationStocks: PRESET_ASSET_WEIGHTS.cash.stocks,
  allocationBonds: PRESET_ASSET_WEIGHTS.cash.bonds,
  allocationCash: PRESET_ASSET_WEIGHTS.cash.cash,
  expectedReturnMean: ALLOCATION_PRESETS.cash.mean,
  returnStdDev: ALLOCATION_PRESETS.cash.stdDev,
  withdrawalTaxRate: 0,
  taxableFraction: 0,
  isSurplus: true,
  investmentPhases: [],
});

export type MonteCarloTranslate = (key: string, options?: { readonly number: number }) => string;

export const getMonteCarloPotLabel = (
  pots: MonteCarloPot[],
  potIndex: number,
  translate: MonteCarloTranslate,
): string => {
  const pot = itemAt(pots, potIndex);

  if (pot.name) {
    return pot.name;
  }

  if (pot.isSurplus) {
    return translate("Surplus cash");
  }

  const ordinal = pots.slice(0, potIndex + 1).filter((other) => !other.isSurplus).length;

  return translate("Pot {{number}}", { number: ordinal });
};

export const getMonteCarloSurplusPotLabel = (
  pots: MonteCarloPot[],
  translate: MonteCarloTranslate,
): string => {
  const surplusPotIndex = pots.findIndex((pot) => pot.isSurplus);

  return surplusPotIndex === -1
    ? translate("Surplus cash")
    : getMonteCarloPotLabel(pots, surplusPotIndex, translate);
};

export interface MonteCarloTaxBand {
  id: string;
  from: number;
  rate: number;
}

export const createMonteCarloTaxBand = (id: string, from = 0): MonteCarloTaxBand => ({
  id,
  from,
  rate: 0,
});

export type MonteCarloWithdrawalRuleConfig = Required<MonteCarloWithdrawalRuleMeta>;

export const WITHDRAWAL_RULE_DEFAULTS: MonteCarloWithdrawalRuleConfig = {
  type: "none",
  prosperityTriggerPct: 0.2,
  prosperityIncreasePct: 0.1,
  preservationTriggerPct: 0.2,
  preservationCutPct: 0.1,
  balanceThresholdMultiple: 1.5,
  consecutiveYears: 3,
  ratchetIncreasePct: 0.05,
  floorPct: 0.15,
  ceilingPct: 0.2,
  upperRateThreshold: 0.06,
  upperCutPct: 0.1,
  lowerRateThreshold: 0.04,
  lowerIncreasePct: 0.05,
};

export interface MonteCarloConfig {
  pots: MonteCarloPot[];
  withdrawalStrategy: MonteCarloWithdrawalStrategy;
  returnModel: MonteCarloReturnModel;
  historicalBlockLength: number;
  withdrawalRule: MonteCarloWithdrawalRuleConfig;
  minimumSpending: number;
  spendingPhases: MonteCarloSpendingPhase[];
  contributions: MonteCarloContribution[];
  incomeStreams: MonteCarloIncomeStream[];
  inflationMean: number | null;
  inflationStdDev: number;
  taxModel: MonteCarloTaxModel;
  taxBands: MonteCarloTaxBand[];
  currentAge: number;
  targetAge: number;
  simulationCount: number;
}

export const MONTE_CARLO_DEFAULTS: MonteCarloConfig = {
  pots: [createMonteCarloSurplusPot("surplus-pot"), createMonteCarloPot("pot-1")],
  withdrawalStrategy: "proportional",
  returnModel: "normal",
  withdrawalRule: WITHDRAWAL_RULE_DEFAULTS,
  minimumSpending: 0,
  spendingPhases: [createMonteCarloSpendingPhase("phase-1")],
  contributions: [],
  incomeStreams: [],
  inflationMean: 0.025,
  inflationStdDev: 0.02,
  taxModel: "flat",
  taxBands: [createMonteCarloTaxBand("band-1")],
  currentAge: 60,
  targetAge: 90,
  simulationCount: 5000,
  historicalBlockLength: DEFAULT_HISTORICAL_BLOCK_LENGTH,
};

export const getMonteCarloHorizonYears = (
  config: Pick<MonteCarloConfig, "currentAge" | "targetAge">,
): number =>
  clamp(Math.round(config.targetAge - config.currentAge), MIN_HORIZON_YEARS, MAX_HORIZON_YEARS);

const hasStartAge = (
  phaseMeta: MonteCarloInvestmentPhaseMeta,
): phaseMeta is MonteCarloInvestmentPhaseMeta & { fromAge: number } =>
  Number.isFinite(phaseMeta.fromAge);

const investmentPhaseFromMeta = (
  phaseMeta: MonteCarloInvestmentPhaseMeta & { fromAge: number },
  pot: MonteCarloInvestmentFields,
  index: number,
): MonteCarloInvestmentPhase => ({
  id: phaseMeta.id || `phase-${index + 1}`,
  fromAge: phaseMeta.fromAge,
  transition: phaseMeta.transition ?? "at-once",
  allocationPreset: phaseMeta.allocationPreset ?? pot.allocationPreset,
  allocationStocks: phaseMeta.allocationStocks ?? pot.allocationStocks,
  allocationBonds: phaseMeta.allocationBonds ?? pot.allocationBonds,
  allocationCash: phaseMeta.allocationCash ?? pot.allocationCash,
  expectedReturnMean: phaseMeta.expectedReturnMean ?? pot.expectedReturnMean,
  returnStdDev: phaseMeta.returnStdDev ?? pot.returnStdDev,
  annualFeeFixed: phaseMeta.annualFeeFixed ?? pot.annualFeeFixed,
  feeAdjustsWithInflation: phaseMeta.feeAdjustsWithInflation ?? pot.feeAdjustsWithInflation,
  annualFeeRate: phaseMeta.annualFeeRate ?? pot.annualFeeRate,
});

const potFromMeta = (potMeta: MonteCarloPotMeta, index: number): MonteCarloPot => {
  const defaults = createMonteCarloPot(potMeta.id || `pot-${index + 1}`);

  const pot: MonteCarloPot = {
    ...defaults,
    name: potMeta.name ?? defaults.name,
    startingBalance: potMeta.startingBalance ?? defaults.startingBalance,
    allocationPreset: potMeta.allocationPreset ?? defaults.allocationPreset,
    allocationStocks: potMeta.allocationStocks ?? defaults.allocationStocks,
    allocationBonds: potMeta.allocationBonds ?? defaults.allocationBonds,
    allocationCash: potMeta.allocationCash ?? defaults.allocationCash,
    expectedReturnMean: potMeta.expectedReturnMean ?? defaults.expectedReturnMean,
    returnStdDev: potMeta.returnStdDev ?? defaults.returnStdDev,
    accessAge: potMeta.accessAge ?? null,
    accountId: potMeta.accountId ?? null,
    withdrawalTaxRate: potMeta.withdrawalTaxRate ?? defaults.withdrawalTaxRate,
    taxableFraction: potMeta.taxableFraction ?? defaults.taxableFraction,
    annualFeeFixed: potMeta.annualFeeFixed ?? defaults.annualFeeFixed,
    feeAdjustsWithInflation: potMeta.feeAdjustsWithInflation ?? defaults.feeAdjustsWithInflation,
    annualFeeRate: potMeta.annualFeeRate ?? defaults.annualFeeRate,
    isSurplus: potMeta.isSurplus ?? defaults.isSurplus,
  };

  return {
    ...pot,
    investmentPhases: (potMeta.investmentPhases ?? [])
      .filter(hasStartAge)
      .map((phaseMeta, phaseIndex) => investmentPhaseFromMeta(phaseMeta, pot, phaseIndex)),
  };
};

const taxBandFromMeta = (bandMeta: MonteCarloTaxBandMeta, index: number): MonteCarloTaxBand => {
  const defaults = createMonteCarloTaxBand(bandMeta.id || `band-${index + 1}`);

  return {
    ...defaults,
    from: bandMeta.from ?? defaults.from,
    rate: bandMeta.rate ?? defaults.rate,
  };
};

const spendingPhaseFromMeta = (
  phaseMeta: MonteCarloSpendingPhaseMeta,
  index: number,
): MonteCarloSpendingPhase => {
  const defaults = createMonteCarloSpendingPhase(phaseMeta.id || `phase-${index + 1}`);

  return {
    ...defaults,
    name: phaseMeta.name ?? defaults.name,
    fromAge: phaseMeta.fromAge ?? null,
    annualWithdrawal: phaseMeta.annualWithdrawal ?? defaults.annualWithdrawal,
  };
};

const contributionFromMeta = (
  contributionMeta: MonteCarloContributionMeta,
  index: number,
): MonteCarloContribution => {
  const defaults = createMonteCarloContribution(
    contributionMeta.id || `contribution-${index + 1}`,
    contributionMeta.potId ?? "",
  );

  return {
    ...defaults,
    name: contributionMeta.name ?? defaults.name,
    fromAge: contributionMeta.fromAge ?? null,
    toAge: contributionMeta.toAge ?? null,
    annualAmount: contributionMeta.annualAmount ?? defaults.annualAmount,
    adjustsWithInflation: contributionMeta.adjustsWithInflation ?? defaults.adjustsWithInflation,
    sourceIncomeStreamId: contributionMeta.sourceIncomeStreamId ?? null,
    beforeTax: contributionMeta.beforeTax ?? defaults.beforeTax,
  };
};

const incomeStreamFromMeta = (
  incomeStreamMeta: MonteCarloIncomeStreamMeta,
  index: number,
): MonteCarloIncomeStream => {
  const defaults = createMonteCarloIncomeStream(incomeStreamMeta.id || `income-${index + 1}`);

  return {
    ...defaults,
    name: incomeStreamMeta.name ?? defaults.name,
    fromAge: incomeStreamMeta.fromAge ?? null,
    toAge: incomeStreamMeta.toAge ?? null,
    annualAmount: incomeStreamMeta.annualAmount ?? defaults.annualAmount,
    adjustsWithInflation: incomeStreamMeta.adjustsWithInflation ?? defaults.adjustsWithInflation,
    taxRate: incomeStreamMeta.taxRate ?? defaults.taxRate,
    taxableFraction: incomeStreamMeta.taxableFraction ?? defaults.taxableFraction,
  };
};

const fromSavedList = <Saved, Item>(
  saved: readonly Saved[] | undefined,
  fromMeta: (item: Saved, index: number) => Item,
  fallback: () => Item[],
): Item[] => (saved === undefined || saved.length === 0 ? fallback() : saved.map(fromMeta));

export const monteCarloConfigFromMeta = (
  meta: MonteCarloMeta | null | undefined,
): MonteCarloConfig => {
  const saved: MonteCarloMeta = meta ?? {};

  return {
    pots: fromSavedList(saved.pots, potFromMeta, () => MONTE_CARLO_DEFAULTS.pots),
    withdrawalStrategy: saved.withdrawalStrategy ?? MONTE_CARLO_DEFAULTS.withdrawalStrategy,
    returnModel: saved.returnModel ?? MONTE_CARLO_DEFAULTS.returnModel,
    withdrawalRule: { ...WITHDRAWAL_RULE_DEFAULTS, ...saved.withdrawalRule },
    minimumSpending: saved.minimumSpending ?? MONTE_CARLO_DEFAULTS.minimumSpending,
    spendingPhases: fromSavedList(saved.spendingPhases, spendingPhaseFromMeta, () => [
      createMonteCarloSpendingPhase("phase-1"),
    ]),
    contributions: fromSavedList(saved.contributions, contributionFromMeta, () => []),
    incomeStreams: fromSavedList(saved.incomeStreams, incomeStreamFromMeta, () => []),
    inflationMean:
      saved.inflationMean === undefined ? MONTE_CARLO_DEFAULTS.inflationMean : saved.inflationMean,
    inflationStdDev: saved.inflationStdDev ?? MONTE_CARLO_DEFAULTS.inflationStdDev,
    taxModel: saved.taxModel ?? MONTE_CARLO_DEFAULTS.taxModel,
    taxBands: fromSavedList(saved.taxBands, taxBandFromMeta, () => [
      createMonteCarloTaxBand("band-1"),
    ]),
    currentAge: saved.currentAge ?? MONTE_CARLO_DEFAULTS.currentAge,
    targetAge: saved.targetAge ?? MONTE_CARLO_DEFAULTS.targetAge,
    simulationCount: saved.simulationCount ?? MONTE_CARLO_DEFAULTS.simulationCount,
    historicalBlockLength:
      saved.historicalBlockLength ?? MONTE_CARLO_DEFAULTS.historicalBlockLength,
  };
};

export type MonteCarloParams = Omit<MonteCarloConfig, "targetAge"> & {
  horizonYears: number;
  seed?: number;
  historicalReturns?: HistoricalAnnualReturn[];
  captureRunDetail?: number;
  deflateToTodaysMoney?: boolean;
};

export type MonteCarloRuleExplanation =
  | {
      kind: "anchor";
      rate: number;
    }
  | {
      kind: "floor-ceiling";
      rate: number;
      unclamped: number;
      floor: number;
      ceiling: number;
      applied: "floor" | "ceiling" | "rate";
    }
  | {
      kind: "factor";
      rule: "guardrails" | "ratcheting" | "boundaries";
      factor: number;
      previousFactor: number;
      planned: number;
      adjusted: number;
      action: "cut" | "raise" | "none";
      currentRate?: number;
      referenceRate?: number;
      ratchetStreak?: number;
    };

// oxlint-disable-next-line typescript/consistent-type-definitions -- The operation output schema is a Record of unknown, which only a type alias satisfies.
export type MonteCarloRunDetailRow = {
  year: number;
  startBalance: number;
  withdrawal: number;
  plannedSpending: number;
  spent: number;
  growth: number;
  endBalance: number;
  potBalances: number[];
  potStartBalances: number[];
  inflation: number | null;
  income: number;
  incomeAmounts: number[];
  incomeTax: number;
  unspentIncome: number;
  surplusSaved: number;
  contributions: number;
  potContributions: number[];
  contributionAmounts: number[];
  potWithdrawals: number[];
  potTaxes: number[];
  potTaxables: number[];
  taxPaid: number;
  feesPaid: number;
  potFees: number[];
  potReturns: (number | null)[];
  ruleExplanation?: MonteCarloRuleExplanation;
  minimumApplied?: boolean;
  inaccessibleBalance?: number;
  afterDepletion?: boolean;
};

export interface MonteCarloPercentileBand {
  year: number;
  p5: number;
  p10: number;
  p25: number;
  p30: number;
  p50: number;
  p70: number;
  p75: number;
  p90: number;
}

export interface MonteCarloResult {
  successRate: number;
  percentileBands: MonteCarloPercentileBand[];
  depletionHistogram: { year: number; count: number }[];
  depletionProbabilityByYear: number[];
  medianEndingBalance: number;
  medianTotalWithdrawn: number;
  medianDepletionYear: number | null;
  earliestDepletionYear: number | null;
  latestDepletionYear: number | null;
  worstRunPath: number[];
  endingBalances: Float64Array;
  depletionYearBySimulation: Int32Array;
  totalWithdrawnBySimulation: Float64Array;
  runDetail?: MonteCarloRunDetailRow[];
  simulationCount: number;
  horizonYears: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const mulberry32 = (seed: number) => {
  // oxlint-disable-next-line no-bitwise -- mulberry32 is defined in 32-bit integer arithmetic; the seeded results depend on it bit for bit
  let state = seed >>> 0;

  return function next() {
    // oxlint-disable-next-line no-bitwise, unicorn/prefer-math-trunc -- mulberry32 is defined in 32-bit integer arithmetic; the seeded results depend on it bit for bit
    state = (state + 0x6d_2b_79_f5) | 0;
    // oxlint-disable-next-line no-bitwise -- mulberry32 is defined in 32-bit integer arithmetic; the seeded results depend on it bit for bit
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    // oxlint-disable-next-line no-bitwise -- mulberry32 is defined in 32-bit integer arithmetic; the seeded results depend on it bit for bit
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);

    // oxlint-disable-next-line no-bitwise -- mulberry32 is defined in 32-bit integer arithmetic; the seeded results depend on it bit for bit
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const makeNormalSampler = (random: () => number) =>
  function nextNormal() {
    const uniform1 = 1 - random();
    const uniform2 = random();

    return Math.sqrt(-2 * Math.log(uniform1)) * Math.cos(2 * Math.PI * uniform2);
  };

const percentileOfSorted = (sorted: Float64Array, percentile: number): number => {
  const position = (sorted.length - 1) * percentile;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);

  if (lower === upper) {
    return itemAt(sorted, lower);
  }

  const weight = position - lower;

  return itemAt(sorted, lower) * (1 - weight) + itemAt(sorted, upper) * weight;
};

export const rankSimulationsWorstFirst = (
  endingBalances: Float64Array,
  depletionYearBySimulation: Int32Array,
): number[] => {
  const rankedIndices = Array.from({ length: endingBalances.length }, (_, index) => index);
  rankedIndices.sort((runA, runB) => {
    const balanceDiff = itemAt(endingBalances, runA) - itemAt(endingBalances, runB);

    if (balanceDiff !== 0) {
      return balanceDiff;
    }

    const runADepletionYear = itemAt(depletionYearBySimulation, runA);
    const runBDepletionYear = itemAt(depletionYearBySimulation, runB);
    const runASurvived = runADepletionYear === -1;
    const runBSurvived = runBDepletionYear === -1;

    if (runASurvived && runBSurvived) {
      return 0;
    }

    if (runASurvived) {
      return 1;
    }

    if (runBSurvived) {
      return -1;
    }

    return runADepletionYear - runBDepletionYear;
  });

  return rankedIndices;
};

interface MonteCarloTaxBandRate {
  from: number;
  rate: number;
}

interface MonteCarloTaxSetup {
  taxModel: MonteCarloTaxModel;
  potTaxRates: number[];
  potTaxableFractions: number[];
  taxBands: MonteCarloTaxBandRate[];
  hasTax: boolean;
  incomeTaxRates: number[];
  incomeTaxableFractions: number[];
  hasIncomeTax: boolean;
  minNetFactor: number;
}

const resolveTaxBands = (bands: MonteCarloTaxBand[] | undefined): MonteCarloTaxBandRate[] => {
  const sorted = (bands ?? [])
    .map((band) => ({
      from: clamp(band.from, 0, MAX_AMOUNT),
      rate: clamp(band.rate, 0, MAX_TAX_BAND_RATE),
    }))
    .toSorted((bandA, bandB) => bandA.from - bandB.from);

  const [first] = sorted;

  return first === undefined || first.from > 0 ? [{ from: 0, rate: 0 }, ...sorted] : sorted;
};

const resolveTaxSetup = (params: MonteCarloParams, pots: MonteCarloPot[]): MonteCarloTaxSetup => {
  const taxModel: MonteCarloTaxModel = params.taxModel ?? "flat";
  const isBands = taxModel === "bands";

  const potTaxRates = pots.map((pot) =>
    clamp(pot.withdrawalTaxRate ?? 0, 0, MAX_WITHDRAWAL_TAX_RATE),
  );

  const potTaxableFractions = pots.map((pot) => clamp(pot.taxableFraction ?? 1, 0, 1));
  const taxBands = resolveTaxBands(params.taxBands);
  const bandsTaxSomething = taxBands.some((band) => band.rate > 0);

  const incomeTaxRates = params.incomeStreams.map((incomeStream) =>
    clamp(incomeStream.taxRate, 0, MAX_WITHDRAWAL_TAX_RATE),
  );

  const incomeTaxableFractions = params.incomeStreams.map((incomeStream) =>
    clamp(incomeStream.taxableFraction, 0, 1),
  );

  const maxTaxRate = isBands
    ? Math.max(0, ...taxBands.map((band) => band.rate))
    : Math.max(0, ...potTaxRates);

  return {
    taxModel,
    potTaxRates,
    potTaxableFractions,
    taxBands,
    hasTax: isBands
      ? bandsTaxSomething && potTaxableFractions.some((fraction) => fraction > 0)
      : potTaxRates.some((rate) => rate > 0),
    incomeTaxRates,
    incomeTaxableFractions,
    hasIncomeTax: isBands
      ? bandsTaxSomething && incomeTaxableFractions.some((fraction) => fraction > 0)
      : incomeTaxRates.some((rate) => rate > 0),
    minNetFactor: 1 - maxTaxRate,
  };
};

const bandTax = (taxBands: MonteCarloTaxBandRate[], taxableIncome: number) => {
  let tax = 0;

  for (const [bandIndex, band] of taxBands.entries()) {
    if (taxableIncome <= band.from) {
      break;
    }

    const upper = taxBands[bandIndex + 1]?.from ?? Infinity;
    tax += band.rate * (Math.min(taxableIncome, upper) - band.from);
  }

  return tax;
};

interface MonteCarloInvestmentTables {
  potWeightsByYear: (MonteCarloAssetWeights | null)[][];
  potMeanByYear: Float64Array[];
  potStdDevByYear: Float64Array[];
  potFeeRateByYear: Float64Array[];
  potFeeFixedByYear: Float64Array[];
  potFeeAdjustsByYear: Uint8Array[];
  hasNormalDrawPotByYear: Uint8Array;
  hasFees: boolean;
}

const resolveInvestmentTables = (
  pots: MonteCarloPot[],
  params: MonteCarloParams,
  horizonYears: number,
): MonteCarloInvestmentTables => {
  const tables: MonteCarloInvestmentTables = {
    potWeightsByYear: [],
    potMeanByYear: [],
    potStdDevByYear: [],
    potFeeRateByYear: [],
    potFeeFixedByYear: [],
    potFeeAdjustsByYear: [],
    hasNormalDrawPotByYear: new Uint8Array(horizonYears + 1),
    hasFees: false,
  };

  for (const pot of pots) {
    const weights = Array.from(
      { length: horizonYears + 1 },
      (): MonteCarloAssetWeights | null => null,
    );

    const means = new Float64Array(horizonYears + 1);
    const stdDevs = new Float64Array(horizonYears + 1);
    const feeRates = new Float64Array(horizonYears + 1);
    const feeFixeds = new Float64Array(horizonYears + 1);
    const feeAdjusts = new Uint8Array(horizonYears + 1);

    for (let year = 1; year <= horizonYears; year += 1) {
      const investment = getPotInvestmentAtAge(
        pot,
        params.currentAge,
        params.currentAge + year - 1,
      );

      const yearWeights = params.returnModel === "normal" ? null : investment.weights;
      weights[year] = yearWeights;

      if (yearWeights === null) {
        tables.hasNormalDrawPotByYear[year] = 1;
      }

      means[year] = investment.mean;
      stdDevs[year] = investment.stdDev;
      feeRates[year] = investment.feeRate;
      feeFixeds[year] = investment.feeFixed;
      feeAdjusts[year] = investment.feeAdjusts ? 1 : 0;

      if (investment.feeRate > 0 || investment.feeFixed > 0) {
        tables.hasFees = true;
      }
    }

    tables.potWeightsByYear.push(weights);
    tables.potMeanByYear.push(means);
    tables.potStdDevByYear.push(stdDevs);
    tables.potFeeRateByYear.push(feeRates);
    tables.potFeeFixedByYear.push(feeFixeds);
    tables.potFeeAdjustsByYear.push(feeAdjusts);
  }

  return tables;
};

interface MonteCarloScheduledItem {
  fromAge: number | null;
  toAge: number | null;
  annualAmount: number;
  adjustsWithInflation: boolean;
}

interface MonteCarloSchedule {
  flatByYear: Float64Array[];
  adjustedByYear: Float64Array[];
}

const isWithinAges = (item: MonteCarloScheduledItem, age: number) =>
  (item.fromAge === null || age >= item.fromAge) && (item.toAge === null || age <= item.toAge);

const scheduleByYear = (
  items: MonteCarloScheduledItem[],
  currentAge: number,
  horizonYears: number,
): MonteCarloSchedule => {
  const flatByYear = Array.from({ length: horizonYears + 1 }, () => new Float64Array(items.length));

  const adjustedByYear = Array.from(
    { length: horizonYears + 1 },
    () => new Float64Array(items.length),
  );

  for (const [itemIndex, item] of items.entries()) {
    const amount = clamp(item.annualAmount, 0, MAX_AMOUNT);
    const target = item.adjustsWithInflation ? adjustedByYear : flatByYear;

    for (let year = 1; year <= horizonYears; year += 1) {
      if (isWithinAges(item, currentAge + year - 1)) {
        itemAt(target, year)[itemIndex] = amount;
      }
    }
  }

  return { flatByYear, adjustedByYear };
};

const scheduledAmount = (
  schedule: MonteCarloSchedule,
  year: number,
  index: number,
  cumulativeInflationNow: number,
) =>
  itemAt(itemAt(schedule.flatByYear, year), index) +
  itemAt(itemAt(schedule.adjustedByYear, year), index) * cumulativeInflationNow;

interface MonteCarloContributionPlan {
  potIndex: number[];
  sourceIndex: number[];
  beforeTax: boolean[];
  schedule: MonteCarloSchedule;
  hasContributions: boolean;
}

const resolveContributionPlan = (
  params: MonteCarloParams,
  pots: MonteCarloPot[],
  horizonYears: number,
): MonteCarloContributionPlan => {
  const potIndex = params.contributions.map((contribution) =>
    pots.findIndex((pot) => pot.id === contribution.potId),
  );

  const sourceIndex = params.contributions.map((contribution) =>
    contribution.sourceIncomeStreamId === null
      ? -1
      : params.incomeStreams.findIndex(
          (incomeStream) => incomeStream.id === contribution.sourceIncomeStreamId,
        ),
  );

  const schedule = scheduleByYear(
    params.contributions.map((contribution, contributionIndex) =>
      itemAt(potIndex, contributionIndex) === -1 ||
      (contribution.sourceIncomeStreamId !== null && itemAt(sourceIndex, contributionIndex) === -1)
        ? { ...contribution, annualAmount: 0 }
        : contribution,
    ),
    params.currentAge,
    horizonYears,
  );

  return {
    potIndex,
    sourceIndex,
    beforeTax: params.contributions.map((contribution) => contribution.beforeTax),
    schedule,
    hasContributions: schedule.flatByYear.some(
      (flat, year) =>
        flat.some((amount) => amount > 0) ||
        itemAt(schedule.adjustedByYear, year).some((amount) => amount > 0),
    ),
  };
};

const plannedTodaySchedule = (params: MonteCarloParams, horizonYears: number) => {
  const spendingPhases = resolveSpendingPhases(params.spendingPhases);
  const plannedTodayByYear = new Float64Array(horizonYears + 1);

  for (let year = 1; year <= horizonYears; year += 1) {
    plannedTodayByYear[year] = clamp(
      getActiveSpendingPhase(spendingPhases, params.currentAge + year - 1).annualWithdrawal,
      0,
      MAX_AMOUNT,
    );
  }

  return plannedTodayByYear;
};

const MAX_EMITTED_AMOUNT = 2 ** 50;

const toSafeAmount = (value: number) => clamp(value, -MAX_EMITTED_AMOUNT, MAX_EMITTED_AMOUNT);

const emit = (value: number, deflator: number) => toSafeAmount(Math.round(value * deflator));

const emitParts = (values: ArrayLike<number>, deflator: number, target: number) => {
  const scaled = Array.from(values, (value) => value * deflator);
  const parts = scaled.map(Math.floor);
  const shortfall = target - parts.reduce((sum, part) => sum + part, 0);

  if (shortfall < 0 || shortfall > parts.length) {
    return Array.from(values, (value) => emit(value, deflator));
  }

  const byLargestRemainder = parts
    .map((_, partIndex) => partIndex)
    .toSorted(
      (partIndexA, partIndexB) =>
        itemAt(scaled, partIndexB) -
          itemAt(parts, partIndexB) -
          (itemAt(scaled, partIndexA) - itemAt(parts, partIndexA)) || partIndexA - partIndexB,
    );

  for (let centIndex = 0; centIndex < shortfall; centIndex += 1) {
    const partIndex = itemAt(byLargestRemainder, centIndex);
    parts[partIndex] = itemAt(parts, partIndex) + 1;
  }

  return parts.map(toSafeAmount);
};

const clampSide = (value: number, floor: number, ceiling: number) => {
  if (value < floor) {
    return "floor";
  }

  if (value > ceiling) {
    return "ceiling";
  }

  return "rate";
};

const percentileBandOf = (year: number, sorted: Float64Array): MonteCarloPercentileBand => ({
  year,
  p5: Math.round(percentileOfSorted(sorted, 0.05)),
  p10: Math.round(percentileOfSorted(sorted, 0.1)),
  p25: Math.round(percentileOfSorted(sorted, 0.25)),
  p30: Math.round(percentileOfSorted(sorted, 0.3)),
  p50: Math.round(percentileOfSorted(sorted, 0.5)),
  p70: Math.round(percentileOfSorted(sorted, 0.7)),
  p75: Math.round(percentileOfSorted(sorted, 0.75)),
  p90: Math.round(percentileOfSorted(sorted, 0.9)),
});

const depletionYearsOf = (
  depletionCounts: number[],
  horizonYears: number,
  totalDepleted: number,
) => {
  let earliestDepletionYear: number | null = null;
  let latestDepletionYear: number | null = null;
  let medianDepletionYear: number | null = null;
  const medianTargetIndex = Math.floor((totalDepleted - 1) / 2);
  let seenDepleted = 0;

  for (let year = 1; year <= horizonYears; year += 1) {
    const count = itemAt(depletionCounts, year);

    if (count === 0) {
      continue;
    }

    earliestDepletionYear ??= year;
    latestDepletionYear = year;

    if (medianDepletionYear === null) {
      seenDepleted += count;

      if (seenDepleted > medianTargetIndex) {
        medianDepletionYear = year;
      }
    }
  }

  return { earliestDepletionYear, latestDepletionYear, medianDepletionYear };
};

interface MonteCarloYearCapture {
  potReturns: (number | null)[];
  potWithdrawals: number[];
  potTaxes: number[];
  potTaxables: number[];
  potFees: number[];
  potStartBalances: number[];
  potContributions: number[];
  contributionAmounts: number[];
}

interface MonteCarloCapturedYear {
  year: number;
  startDeflator: number;
  endDeflator: number;
  yearStartTotal: number;
  contributions: number;
  withdrawalTaken: number;
  netDelivered: number;
  grossIncome: number;
  incomeTax: number;
  plannedSpending: number;
  incomeTowardsSpending: number;
  unspentIncome: number;
  surplusSaved: number;
  inflation: number | null;
  ruleExplanation: MonteCarloRuleExplanation | null;
  minimumApplied: boolean;
  fees: number;
  fundingShortfall: boolean;
  failurePotSnapshot: number[];
}

interface MonteCarloWithdrawalDecision {
  withdrawal: number;
  explanation: MonteCarloRuleExplanation | null;
}

interface MonteCarloFundedWithdrawal {
  withdrawalTaken: number;
  netDelivered: number;
  surplusSaved: number;
  failurePotSnapshot: number[];
}

export const runMonteCarloSimulation = (params: MonteCarloParams): MonteCarloResult => {
  const pots = (params.pots.length > 0 ? params.pots : MONTE_CARLO_DEFAULTS.pots).map((pot) =>
    pot.isSurplus ? { ...createMonteCarloSurplusPot(pot.id), name: pot.name } : pot,
  );

  const potCount = pots.length;
  const potStartBalances = pots.map((pot) => clamp(pot.startingBalance, 0, MAX_AMOUNT));
  const isSequential = params.withdrawalStrategy === "sequential";
  const isBestPerformer = params.withdrawalStrategy === "best-performer";
  const isTargetMix = params.withdrawalStrategy === "target-mix";
  const previousReturns = new Float64Array(potCount);
  const potIdealBalances = new Float64Array(potCount);
  const potTakes = new Float64Array(potCount);
  const potBalances = new Float64Array(potCount);

  const potAccessFromYear = pots.map((pot) =>
    pot.accessAge === null ? 1 : Math.max(1, Math.round(pot.accessAge - params.currentAge) + 1),
  );

  const {
    taxModel,
    potTaxRates,
    potTaxableFractions,
    taxBands,
    hasTax,
    incomeTaxRates,
    incomeTaxableFractions,
    hasIncomeTax,
    minNetFactor,
  } = resolveTaxSetup(params, pots);

  const { incomeStreams, returnModel, inflationMean } = params;
  const incomeCount = incomeStreams.length;

  const takenTax = (potIndex: number) => itemAt(potTakes, potIndex) * itemAt(potTaxRates, potIndex);

  const takenTaxable = (potIndex: number) =>
    itemAt(potTakes, potIndex) * itemAt(potTaxableFractions, potIndex);

  const sumOverPots = (valueOf: (potIndex: number) => number) => {
    let sum = 0;

    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      sum += valueOf(potIndex);
    }

    return sum;
  };

  const taxForTakes = (cumulativeInflationNow: number, taxableIncomeBase: number) => {
    if (!hasTax) {
      return 0;
    }

    if (taxModel === "flat") {
      return sumOverPots(takenTax);
    }

    const taxable = sumOverPots(takenTaxable);
    const baseToday = taxableIncomeBase / cumulativeInflationNow;

    return (
      (bandTax(taxBands, baseToday + taxable / cumulativeInflationNow) -
        bandTax(taxBands, baseToday)) *
      cumulativeInflationNow
    );
  };

  const assessedTaxable = (potIndex: number) => {
    if (taxModel === "bands") {
      return takenTaxable(potIndex);
    }

    return itemAt(potTaxRates, potIndex) > 0 ? itemAt(potTakes, potIndex) : 0;
  };

  const captureTaxables = (into: number[]) => {
    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      into[potIndex] = assessedTaxable(potIndex);
    }
  };

  const attributeTaxToPots = (totalTax: number, into: number[]) => {
    if (totalTax <= 0) {
      return;
    }

    if (taxModel === "flat") {
      for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
        into[potIndex] = takenTax(potIndex);
      }

      return;
    }

    const taxableTotal = sumOverPots(takenTaxable);

    if (taxableTotal <= 0) {
      return;
    }

    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      into[potIndex] = totalTax * (takenTaxable(potIndex) / taxableTotal);
    }
  };

  const surplusPotIndex = pots.findIndex((pot) => pot.isSurplus);

  const canDrain = (potIndex: number, year: number) =>
    year >= itemAt(potAccessFromYear, potIndex) && potIndex !== surplusPotIndex;

  const drainInOrder = (grossTotal: number, year: number) => {
    const potOrder = pots.map((_, potIndex) => potIndex);

    const drainOrder = isBestPerformer
      ? potOrder.toSorted(
          (potA, potB) => itemAt(previousReturns, potB) - itemAt(previousReturns, potA),
        )
      : potOrder;

    let remaining = grossTotal;

    for (let orderIndex = 0; orderIndex < potCount && remaining > 0; orderIndex += 1) {
      const potIndex = itemAt(drainOrder, orderIndex);

      if (canDrain(potIndex, year)) {
        const take = Math.min(itemAt(potBalances, potIndex), remaining);
        potTakes[potIndex] = take;
        remaining -= take;
      }
    }
  };

  const drainResidue = (remainingAfterExcess: number, year: number) => {
    let remaining = remainingAfterExcess;

    for (let potIndex = 0; potIndex < potCount && remaining > 0; potIndex += 1) {
      if (canDrain(potIndex, year)) {
        const take = Math.min(
          itemAt(potBalances, potIndex) - itemAt(potTakes, potIndex),
          remaining,
        );

        potTakes[potIndex] = itemAt(potTakes, potIndex) + take;
        remaining -= take;
      }
    }
  };

  const excessOf = (potIndex: number) =>
    itemAt(potBalances, potIndex) - itemAt(potIdealBalances, potIndex);

  const drainTowardTargetMix = (grossTotal: number, year: number, accessibleTotal: number) => {
    const targetAccessible = sumOverPots((potIndex) =>
      canDrain(potIndex, year) ? itemAt(potStartBalances, potIndex) : 0,
    );

    const remainingTotal = accessibleTotal - grossTotal;

    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      potIdealBalances[potIndex] =
        canDrain(potIndex, year) && targetAccessible > 0
          ? (itemAt(potStartBalances, potIndex) / targetAccessible) * remainingTotal
          : 0;
    }

    const drainOrder = pots
      .map((_, potIndex) => potIndex)
      .toSorted((potA, potB) => excessOf(potB) - excessOf(potA));

    let remaining = grossTotal;

    for (let orderIndex = 0; orderIndex < potCount && remaining > 0; orderIndex += 1) {
      const potIndex = itemAt(drainOrder, orderIndex);
      const excess = excessOf(potIndex);

      if (canDrain(potIndex, year) && excess > 0) {
        const take = Math.min(remaining, itemAt(potBalances, potIndex), excess);
        potTakes[potIndex] = take;
        remaining -= take;
      }
    }

    drainResidue(remaining, year);
  };

  const drainProportionally = (grossTotal: number, year: number, accessibleTotal: number) => {
    let lastDrainableIndex = -1;

    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      if (canDrain(potIndex, year)) {
        lastDrainableIndex = potIndex;
      }
    }

    let remaining = grossTotal;

    for (let potIndex = 0; potIndex < lastDrainableIndex; potIndex += 1) {
      if (canDrain(potIndex, year)) {
        const take = grossTotal * (itemAt(potBalances, potIndex) / accessibleTotal);
        potTakes[potIndex] = take;
        remaining -= take;
      }
    }

    if (lastDrainableIndex >= 0) {
      potTakes[lastDrainableIndex] = remaining;
    }
  };

  const splitAcrossPots = (grossTotal: number, year: number, accessibleTotal: number) => {
    if (isSequential || isBestPerformer) {
      drainInOrder(grossTotal, year);
    } else if (isTargetMix) {
      drainTowardTargetMix(grossTotal, year, accessibleTotal);
    } else {
      drainProportionally(grossTotal, year, accessibleTotal);
    }
  };

  const computeTakes = (grossTotal: number, year: number, accessibleTotal: number) => {
    potTakes.fill(0);

    if (grossTotal <= 0 || accessibleTotal <= 0) {
      return;
    }

    let remainingGross = grossTotal;
    let remainingAccessible = accessibleTotal;

    if (surplusPotIndex !== -1 && year >= itemAt(potAccessFromYear, surplusPotIndex)) {
      const take = Math.min(itemAt(potBalances, surplusPotIndex), remainingGross);
      potTakes[surplusPotIndex] = take;
      remainingGross -= take;
      remainingAccessible -= itemAt(potBalances, surplusPotIndex);
    }

    if (remainingGross > 0 && remainingAccessible > 0) {
      splitAcrossPots(remainingGross, year, remainingAccessible);
    }
  };

  const history =
    params.historicalReturns !== undefined && params.historicalReturns.length > 0
      ? params.historicalReturns
      : HISTORICAL_ANNUAL_RETURNS;

  const historyCount = history.length;
  const inflationStdDev = inflationMean === null ? 0 : Math.max(0, params.inflationStdDev);
  const horizonYears = clamp(Math.round(params.horizonYears), MIN_HORIZON_YEARS, MAX_HORIZON_YEARS);

  const {
    potWeightsByYear,
    potMeanByYear,
    potStdDevByYear,
    potFeeRateByYear,
    potFeeFixedByYear,
    potFeeAdjustsByYear,
    hasNormalDrawPotByYear,
    hasFees,
  } = resolveInvestmentTables(pots, params, horizonYears);

  const plannedTodayByYear = plannedTodaySchedule(params, horizonYears);
  const contributionCount = params.contributions.length;
  const contributionPlan = resolveContributionPlan(params, pots, horizonYears);
  const incomeSchedule = scheduleByYear(incomeStreams, params.currentAge, horizonYears);
  const yearContributionAmounts = new Float64Array(contributionCount);
  const yearIncomeGross = new Float64Array(incomeCount);
  const yearIncomeRemaining = new Float64Array(incomeCount);

  const payFromIncome = (contributionIndex: number, scheduled: number) => {
    const sourceIndex = itemAt(contributionPlan.sourceIndex, contributionIndex);
    const amount = Math.min(scheduled, itemAt(yearIncomeRemaining, sourceIndex));
    yearIncomeRemaining[sourceIndex] = itemAt(yearIncomeRemaining, sourceIndex) - amount;
    yearContributionAmounts[contributionIndex] = amount;
  };

  const settleIncome = (year: number, cumulativeInflationNow: number) => {
    let grossIncome = 0;

    for (let incomeIndex = 0; incomeIndex < incomeCount; incomeIndex += 1) {
      const gross = scheduledAmount(incomeSchedule, year, incomeIndex, cumulativeInflationNow);
      yearIncomeGross[incomeIndex] = gross;
      yearIncomeRemaining[incomeIndex] = gross;
      grossIncome += gross;
    }

    return grossIncome;
  };

  const settleContributions = (
    year: number,
    cumulativeInflationNow: number,
    beforeTax: boolean,
  ) => {
    for (let contributionIndex = 0; contributionIndex < contributionCount; contributionIndex += 1) {
      const scheduled = scheduledAmount(
        contributionPlan.schedule,
        year,
        contributionIndex,
        cumulativeInflationNow,
      );

      const fromOutside = itemAt(contributionPlan.sourceIndex, contributionIndex) === -1;
      const isBeforeTax = itemAt(contributionPlan.beforeTax, contributionIndex);

      if (beforeTax && fromOutside) {
        yearContributionAmounts[contributionIndex] = scheduled;
      } else if (!fromOutside && isBeforeTax === beforeTax) {
        payFromIncome(contributionIndex, scheduled);
      }
    }
  };

  const taxableOf = (incomeIndex: number) =>
    itemAt(yearIncomeRemaining, incomeIndex) * itemAt(incomeTaxableFractions, incomeIndex);

  const taxIncome = (cumulativeInflationNow: number) => {
    if (hasIncomeTax && taxModel === "flat") {
      let incomeTax = 0;

      for (let incomeIndex = 0; incomeIndex < incomeCount; incomeIndex += 1) {
        const tax = itemAt(yearIncomeRemaining, incomeIndex) * itemAt(incomeTaxRates, incomeIndex);
        yearIncomeRemaining[incomeIndex] = itemAt(yearIncomeRemaining, incomeIndex) - tax;
        incomeTax += tax;
      }

      return { incomeTax, taxableIncomeBase: 0 };
    }

    if (taxModel !== "bands") {
      return { incomeTax: 0, taxableIncomeBase: 0 };
    }

    let taxableIncomeBase = 0;

    for (let incomeIndex = 0; incomeIndex < incomeCount; incomeIndex += 1) {
      taxableIncomeBase += taxableOf(incomeIndex);
    }

    if (!hasIncomeTax || taxableIncomeBase <= 0) {
      return { incomeTax: 0, taxableIncomeBase };
    }

    const incomeTax =
      bandTax(taxBands, taxableIncomeBase / cumulativeInflationNow) * cumulativeInflationNow;

    for (let incomeIndex = 0; incomeIndex < incomeCount; incomeIndex += 1) {
      yearIncomeRemaining[incomeIndex] =
        itemAt(yearIncomeRemaining, incomeIndex) -
        incomeTax * (taxableOf(incomeIndex) / taxableIncomeBase);
    }

    return { incomeTax, taxableIncomeBase };
  };

  const settleYearFlows = (
    year: number,
    cumulativeInflationNow: number,
    withContributions: boolean,
  ) => {
    const grossIncome = settleIncome(year, cumulativeInflationNow);
    yearContributionAmounts.fill(0);

    if (withContributions) {
      settleContributions(year, cumulativeInflationNow, true);
    }

    const { incomeTax, taxableIncomeBase } = taxIncome(cumulativeInflationNow);

    if (withContributions) {
      settleContributions(year, cumulativeInflationNow, false);
    }

    let spendableIncome = 0;

    for (let incomeIndex = 0; incomeIndex < incomeCount; incomeIndex += 1) {
      spendableIncome += itemAt(yearIncomeRemaining, incomeIndex);
    }

    return { grossIncome, incomeTax, taxableIncomeBase, spendableIncome };
  };

  const potFundedPlannedTodayByYear = new Float64Array(horizonYears + 1);
  let firstSpendingYear = Infinity;

  for (let year = 1; year <= horizonYears; year += 1) {
    const { spendableIncome } = settleYearFlows(year, 1, true);
    const potFunded = Math.max(0, itemAt(plannedTodayByYear, year) - spendableIncome);
    potFundedPlannedTodayByYear[year] = potFunded;

    if (potFunded > 0 && year < firstSpendingYear) {
      firstSpendingYear = year;
    }
  }

  const deflate = params.deflateToTodaysMoney === true && inflationMean !== null;

  const simulationCount =
    returnModel === "historical-sequence"
      ? historyCount
      : clamp(Math.round(params.simulationCount), MIN_SIMULATION_COUNT, MAX_SIMULATION_COUNT);

  const blockContinueProbability =
    1 -
    1 /
      clamp(params.historicalBlockLength, MIN_HISTORICAL_BLOCK_LENGTH, MAX_HISTORICAL_BLOCK_LENGTH);

  const random = mulberry32(params.seed ?? DEFAULT_SIMULATION_SEED);
  const nextNormal = makeNormalSampler(random);

  const balancesByYear = Array.from(
    { length: horizonYears + 1 },
    () => new Float64Array(simulationCount),
  );

  const depletionCounts = zeros(horizonYears + 1);
  let survivedCount = 0;
  let worstSimIndex = 0;
  let worstDepletionYear = Infinity;
  let worstFinalBalance = Infinity;
  const startingTotal = potStartBalances.reduce((sum, balance) => sum + balance, 0);
  const rule = params.withdrawalRule;
  const minimumSpending = clamp(params.minimumSpending, 0, MAX_AMOUNT);

  const accessibleSum = (balances: ArrayLike<number>, year: number) =>
    sumOverPots((potIndex) =>
      year >= itemAt(potAccessFromYear, potIndex) ? itemAt(balances, potIndex) : 0,
    );

  const accessibleStartByYear = Float64Array.from({ length: horizonYears + 1 }, (_, year) =>
    year === 0 ? 0 : accessibleSum(potStartBalances, year),
  );

  const withdrawnTotals = new Float64Array(simulationCount);
  const depletionYearBySimulation = new Int32Array(simulationCount).fill(-1);
  const captureIndex = params.captureRunDetail ?? -1;
  const capturing = captureIndex >= 0 && captureIndex < simulationCount;
  const runDetail: MonteCarloRunDetailRow[] = [];

  let total = 0;
  let adjustmentFactor = 1;
  let floorCeilingAnchorRate = 0;
  let cumulativeInflation = 1;
  let previousHistoryIndex = -1;
  let ratchetStreak = 0;
  let withdrawnSum = 0;
  let depleted = false;
  let simulationDepletionYear = Infinity;

  const depositContributions = (capture: MonteCarloYearCapture | null) => {
    let contributionsThisYear = 0;

    if (!contributionPlan.hasContributions) {
      return contributionsThisYear;
    }

    if (capture !== null) {
      capture.potStartBalances = [...potBalances];
    }

    for (let contributionIndex = 0; contributionIndex < contributionCount; contributionIndex += 1) {
      const deposit = itemAt(yearContributionAmounts, contributionIndex);

      if (deposit > 0) {
        const potIndex = itemAt(contributionPlan.potIndex, contributionIndex);
        potBalances[potIndex] = itemAt(potBalances, potIndex) + deposit;
        total += deposit;
        contributionsThisYear += deposit;

        if (capture !== null) {
          capture.potContributions[potIndex] = itemAt(capture.potContributions, potIndex) + deposit;
        }
      }
    }

    return contributionsThisYear;
  };

  const pickHistoryIndex = (simulationIndex: number, year: number) => {
    if (returnModel === "historical-bootstrap") {
      return Math.floor(random() * historyCount);
    }

    if (returnModel === "historical-block-bootstrap") {
      previousHistoryIndex =
        previousHistoryIndex >= 0 && random() < blockContinueProbability
          ? (previousHistoryIndex + 1) % historyCount
          : Math.floor(random() * historyCount);

      return previousHistoryIndex;
    }

    if (returnModel === "historical-sequence") {
      return (simulationIndex + year - 1) % historyCount;
    }

    return -1;
  };

  const floorCeilingWithdrawal = (
    year: number,
    planned: number,
    accessibleTotal: number,
    startDeflator: number,
    isCapturedRun: boolean,
  ): MonteCarloWithdrawalDecision => {
    if (year === firstSpendingYear) {
      floorCeilingAnchorRate = accessibleTotal > 0 ? planned / accessibleTotal : 0;
    }

    const anchor: MonteCarloRuleExplanation | null =
      isCapturedRun && year === firstSpendingYear
        ? { kind: "anchor", rate: floorCeilingAnchorRate }
        : null;

    if (planned <= 0 || year <= firstSpendingYear) {
      return { withdrawal: planned, explanation: anchor };
    }

    const unclamped = floorCeilingAnchorRate * accessibleTotal;
    const floorAmount = planned * (1 - rule.floorPct);
    const ceilingAmount = planned * (1 + rule.ceilingPct);
    const withdrawal = clamp(unclamped, floorAmount, ceilingAmount);

    if (!isCapturedRun) {
      return { withdrawal, explanation: null };
    }

    return {
      withdrawal,
      explanation: {
        kind: "floor-ceiling",
        rate: floorCeilingAnchorRate,
        unclamped: emit(unclamped, startDeflator),
        floor: emit(floorAmount, startDeflator),
        ceiling: emit(ceilingAmount, startDeflator),
        applied: clampSide(unclamped, floorAmount, ceilingAmount),
      },
    };
  };

  const referenceRateOf = (year: number) =>
    itemAt(potFundedPlannedTodayByYear, year) / itemAt(accessibleStartByYear, year);

  const guardrailsAction = (year: number, currentRate: number) => {
    const referenceRate = referenceRateOf(year);

    if (currentRate > referenceRate * (1 + rule.preservationTriggerPct)) {
      adjustmentFactor *= 1 - rule.preservationCutPct;

      return "cut";
    }

    if (currentRate < referenceRate * (1 - rule.prosperityTriggerPct)) {
      adjustmentFactor *= 1 + rule.prosperityIncreasePct;

      return "raise";
    }

    return "none";
  };

  const ratchetingAction = (year: number, accessibleTotal: number) => {
    if (accessibleTotal <= itemAt(accessibleStartByYear, year) * rule.balanceThresholdMultiple) {
      ratchetStreak = 0;

      return "none";
    }

    ratchetStreak += 1;

    if (ratchetStreak < rule.consecutiveYears) {
      return "none";
    }

    adjustmentFactor *= 1 + rule.ratchetIncreasePct;
    ratchetStreak = 0;

    return "raise";
  };

  const boundariesAction = (currentRate: number) => {
    if (currentRate > rule.upperRateThreshold) {
      adjustmentFactor *= 1 - rule.upperCutPct;

      return "cut";
    }

    if (currentRate < rule.lowerRateThreshold) {
      adjustmentFactor *= 1 + rule.lowerIncreasePct;

      return "raise";
    }

    return "none";
  };

  const factorRuleAction = (
    factorRule: "guardrails" | "ratcheting" | "boundaries",
    year: number,
    currentRate: number,
    accessibleTotal: number,
  ): "cut" | "raise" | "none" => {
    if (factorRule === "guardrails") {
      return guardrailsAction(year, currentRate);
    }

    if (factorRule === "ratcheting") {
      return ratchetingAction(year, accessibleTotal);
    }

    return boundariesAction(currentRate);
  };

  const factorRuleWithdrawal = (
    year: number,
    planned: number,
    accessibleTotal: number,
    startDeflator: number,
    isCapturedRun: boolean,
  ): MonteCarloWithdrawalDecision => {
    const factorRule = rule.type;

    if (
      factorRule === "none" ||
      factorRule === "floor-ceiling" ||
      planned <= 0 ||
      year <= firstSpendingYear ||
      accessibleTotal <= 0 ||
      itemAt(accessibleStartByYear, year) <= 0
    ) {
      return { withdrawal: planned * adjustmentFactor, explanation: null };
    }

    const currentRate = (planned * adjustmentFactor) / accessibleTotal;
    const previousFactor = adjustmentFactor;
    const action = factorRuleAction(factorRule, year, currentRate, accessibleTotal);
    const withdrawal = planned * adjustmentFactor;

    if (!isCapturedRun) {
      return { withdrawal, explanation: null };
    }

    return {
      withdrawal,
      explanation: {
        kind: "factor",
        rule: factorRule,
        factor: adjustmentFactor,
        previousFactor,
        planned: emit(planned, startDeflator),
        adjusted: emit(planned * adjustmentFactor, startDeflator),
        action,
        ...((factorRule === "guardrails" || factorRule === "boundaries") && { currentRate }),
        ...(factorRule === "guardrails" && { referenceRate: referenceRateOf(year) }),
        ...(factorRule === "ratcheting" && action === "none" && { ratchetStreak }),
      },
    };
  };

  const startCapture = (): MonteCarloYearCapture => ({
    potReturns: Array.from({ length: potCount }, (): number | null => null),
    potWithdrawals: zeros(potCount),
    potTaxes: zeros(potCount),
    potTaxables: zeros(potCount),
    potFees: zeros(potCount),
    potStartBalances: [],
    potContributions: zeros(potCount),
    contributionAmounts: [],
  });

  const failYear = (
    year: number,
    accessibleTotal: number,
    accessibleNetCapacity: number,
    startDeflator: number,
    capture: MonteCarloYearCapture | null,
  ): MonteCarloFundedWithdrawal => {
    withdrawnSum = toSafeAmount(withdrawnSum + accessibleTotal * startDeflator);
    const netDelivered = Math.max(0, accessibleNetCapacity);
    let failurePotSnapshot: number[] = [];

    if (capture !== null) {
      const isAccessible = (potIndex: number) => year >= itemAt(potAccessFromYear, potIndex);

      failurePotSnapshot = Array.from(potBalances, (balance, potIndex) =>
        isAccessible(potIndex) ? 0 : Math.round(balance),
      );

      capture.potWithdrawals = Array.from(potBalances, (balance, potIndex) =>
        isAccessible(potIndex) ? balance : 0,
      );

      attributeTaxToPots(accessibleTotal - netDelivered, capture.potTaxes);

      if (hasTax) {
        captureTaxables(capture.potTaxables);
      }
    }

    potBalances.fill(0);
    total = 0;
    depleted = true;
    simulationDepletionYear = year;
    depletionCounts[year] = itemAt(depletionCounts, year) + 1;

    return { withdrawalTaken: accessibleTotal, netDelivered, surplusSaved: 0, failurePotSnapshot };
  };

  const grossForNet = (
    netRequired: number,
    year: number,
    accessibleTotal: number,
    taxableIncomeBase: number,
  ) => {
    if (!hasTax) {
      return netRequired;
    }

    let grossTotal = netRequired;

    for (let iteration = 0; iteration < 40; iteration += 1) {
      computeTakes(grossTotal, year, accessibleTotal);
      const next = netRequired + taxForTakes(cumulativeInflation, taxableIncomeBase);
      const converged = Math.abs(next - grossTotal) <= 1e-7 * Math.max(1, next);
      grossTotal = next;

      if (converged) {
        break;
      }
    }

    return Math.min(grossTotal, accessibleTotal);
  };

  const potYearReturn = (
    potIndex: number,
    year: number,
    historyIndex: number,
    marketShock: number,
  ) => {
    const weights = itemAt(itemAt(potWeightsByYear, potIndex), year);

    if (weights !== null && historyIndex >= 0) {
      const historicalYear = itemAt(history, historyIndex);

      return (
        weights.stocks * historicalYear.stocks +
        weights.bonds * historicalYear.bonds +
        weights.cash * historicalYear.cash
      );
    }

    return (
      itemAt(itemAt(potMeanByYear, potIndex), year) +
      itemAt(itemAt(potStdDevByYear, potIndex), year) * marketShock
    );
  };

  const growPots = (year: number, historyIndex: number, capture: MonteCarloYearCapture | null) => {
    const marketShock = itemAt(hasNormalDrawPotByYear, year) === 1 ? nextNormal() : 0;
    total = 0;

    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      if (itemAt(potBalances, potIndex) > 0) {
        const yearReturn = potYearReturn(potIndex, year, historyIndex, marketShock);

        if (capture !== null) {
          capture.potReturns[potIndex] = yearReturn;
        }

        previousReturns[potIndex] = yearReturn;
        potBalances[potIndex] = Math.max(0, itemAt(potBalances, potIndex) * (1 + yearReturn));
      }

      total += itemAt(potBalances, potIndex);
    }
  };

  const fundYear = (
    year: number,
    netRequired: number,
    accessibleTotal: number,
    taxableIncomeBase: number,
    startDeflator: number,
    capture: MonteCarloYearCapture | null,
  ) => {
    const grossTotal = grossForNet(netRequired, year, accessibleTotal, taxableIncomeBase);
    computeTakes(grossTotal, year, accessibleTotal);

    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      potBalances[potIndex] = itemAt(potBalances, potIndex) - itemAt(potTakes, potIndex);
    }

    withdrawnSum = toSafeAmount(withdrawnSum + grossTotal * startDeflator);

    if (capture !== null) {
      capture.potWithdrawals = [...potTakes];
      attributeTaxToPots(grossTotal - netRequired, capture.potTaxes);

      if (hasTax) {
        captureTaxables(capture.potTaxables);
      }
    }

    return grossTotal;
  };

  const saveSurplus = (unspentIncome: number) => {
    if (surplusPotIndex === -1) {
      return 0;
    }

    potBalances[surplusPotIndex] = itemAt(potBalances, surplusPotIndex) + unspentIncome;

    return unspentIncome;
  };

  const realizeInflation = (historyIndex: number) => {
    if (inflationMean === null) {
      return null;
    }

    let rate = inflationMean;

    if (historyIndex >= 0) {
      rate = itemAt(history, historyIndex).inflation;
    } else if (inflationStdDev > 0) {
      rate = Math.max(-0.9, inflationMean + inflationStdDev * nextNormal());
    }

    cumulativeInflation *= 1 + rate;

    return rate;
  };

  const potFeeOf = (potIndex: number, year: number) =>
    itemAt(potBalances, potIndex) * itemAt(itemAt(potFeeRateByYear, potIndex), year) +
    itemAt(itemAt(potFeeFixedByYear, potIndex), year) *
      (itemAt(itemAt(potFeeAdjustsByYear, potIndex), year) === 1 ? cumulativeInflation : 1);

  const chargeFees = (year: number, capture: MonteCarloYearCapture | null) => {
    let feesThisYear = 0;

    for (let potIndex = 0; potIndex < potCount; potIndex += 1) {
      if (itemAt(potBalances, potIndex) <= 0) {
        continue;
      }

      const charged = Math.min(itemAt(potBalances, potIndex), potFeeOf(potIndex, year));
      potBalances[potIndex] = itemAt(potBalances, potIndex) - charged;
      feesThisYear += charged;

      if (capture !== null) {
        capture.potFees[potIndex] = charged;
      }
    }

    total = sumOverPots((potIndex) => itemAt(potBalances, potIndex));

    return feesThisYear;
  };

  const recordCapturedYear = (captured: MonteCarloCapturedYear, capture: MonteCarloYearCapture) => {
    const { startDeflator, endDeflator } = captured;
    const startBalance = emit(captured.yearStartTotal - captured.contributions, startDeflator);
    const contributions = emit(captured.contributions, startDeflator);
    const withdrawal = emit(captured.withdrawalTaken, startDeflator);
    const taxPaid = emit(captured.withdrawalTaken - captured.netDelivered, startDeflator);
    const income = emit(captured.grossIncome, startDeflator);

    const base = {
      year: captured.year,
      startBalance,
      plannedSpending: emit(captured.plannedSpending, startDeflator),
      spent: emit(captured.incomeTowardsSpending + captured.netDelivered, startDeflator),
      ...(captured.ruleExplanation !== null && { ruleExplanation: captured.ruleExplanation }),
      ...(captured.minimumApplied && { minimumApplied: true }),
      inflation: captured.inflation,
      income,
      incomeAmounts: emitParts(yearIncomeGross, startDeflator, income),
      incomeTax: emit(captured.incomeTax, startDeflator),
      unspentIncome: emit(captured.unspentIncome, startDeflator),
      surplusSaved: emit(captured.surplusSaved, startDeflator),
      contributions,
      potContributions: emitParts(capture.potContributions, startDeflator, contributions),
      contributionAmounts: emitParts(capture.contributionAmounts, startDeflator, contributions),
      withdrawal,
      taxPaid,
      potWithdrawals: emitParts(capture.potWithdrawals, startDeflator, withdrawal),
      potTaxes: emitParts(capture.potTaxes, startDeflator, taxPaid),
      potTaxables: capture.potTaxables.map((taxable) => emit(taxable, startDeflator)),
      potStartBalances: emitParts(capture.potStartBalances, startDeflator, startBalance),
    };

    if (captured.fundingShortfall) {
      const locked = emit(captured.yearStartTotal - captured.withdrawalTaken, startDeflator);

      runDetail.push({
        ...base,
        growth: 0,
        feesPaid: 0,
        potFees: capture.potFees.map(() => 0),
        endBalance: 0,
        potBalances: emitParts(captured.failurePotSnapshot, startDeflator, locked),
        potReturns: capture.potReturns,
        ...(locked > 0 && { inaccessibleBalance: locked }),
      });

      return;
    }

    const feesPaid = emit(captured.fees, endDeflator);
    const endBalance = emit(total, endDeflator);

    runDetail.push({
      ...base,
      growth: toSafeAmount(
        Math.round(
          (total + captured.fees) * endDeflator -
            (captured.yearStartTotal - captured.withdrawalTaken + captured.surplusSaved) *
              startDeflator,
        ),
      ),
      feesPaid,
      potFees: emitParts(capture.potFees, endDeflator, feesPaid),
      endBalance,
      potBalances: emitParts(potBalances, endDeflator, endBalance),
      potReturns: capture.potReturns.map((potReturn) =>
        potReturn === null ? null : (1 + potReturn) * (endDeflator / startDeflator) - 1,
      ),
    });
  };

  const withdrawalFor = (
    year: number,
    planned: number,
    accessibleTotal: number,
    startDeflator: number,
    isCapturedRun: boolean,
  ) =>
    rule.type === "floor-ceiling"
      ? floorCeilingWithdrawal(year, planned, accessibleTotal, startDeflator, isCapturedRun)
      : factorRuleWithdrawal(year, planned, accessibleTotal, startDeflator, isCapturedRun);

  const netCapacityOf = (
    year: number,
    accessibleTotal: number,
    netRequired: number,
    taxableIncomeBase: number,
  ) => {
    if (hasTax && accessibleTotal * minNetFactor <= netRequired) {
      computeTakes(accessibleTotal, year, accessibleTotal);

      return accessibleTotal - taxForTakes(cumulativeInflation, taxableIncomeBase);
    }

    return accessibleTotal;
  };

  const simulateYear = (simulationIndex: number, year: number) => {
    const isCapturedRun = capturing && simulationIndex === captureIndex;
    const startDeflator = deflate ? 1 / cumulativeInflation : 1;
    const flows = settleYearFlows(year, cumulativeInflation, true);
    const capture = isCapturedRun ? startCapture() : null;
    const contributionsThisYear = depositContributions(capture);

    if (capture !== null) {
      capture.contributionAmounts = [...yearContributionAmounts];
    }

    const totalPlanned = itemAt(plannedTodayByYear, year) * cumulativeInflation;
    const incomeTowardsSpending = Math.min(flows.spendableIncome, totalPlanned);
    const planned = totalPlanned - incomeTowardsSpending;
    const historyIndex = pickHistoryIndex(simulationIndex, year);
    const accessibleTotal = accessibleSum(potBalances, year);
    const decision = withdrawalFor(year, planned, accessibleTotal, startDeflator, isCapturedRun);

    const minimumFromPots = Math.max(
      0,
      minimumSpending * cumulativeInflation - incomeTowardsSpending,
    );

    const minimumApplied =
      rule.type !== "none" &&
      minimumSpending > 0 &&
      planned > 0 &&
      decision.withdrawal < minimumFromPots;

    const netRequired = minimumApplied ? minimumFromPots : decision.withdrawal;
    const yearStartTotal = total;

    if (capture !== null && capture.potStartBalances.length === 0) {
      capture.potStartBalances = [...potBalances];
    }

    const accessibleNetCapacity = netCapacityOf(
      year,
      accessibleTotal,
      netRequired,
      flows.taxableIncomeBase,
    );

    const fundingShortfall = netRequired > 0 && accessibleNetCapacity < netRequired;

    const funded = fundingShortfall
      ? failYear(year, accessibleTotal, accessibleNetCapacity, startDeflator, capture)
      : {
          withdrawalTaken: fundYear(
            year,
            netRequired,
            accessibleTotal,
            flows.taxableIncomeBase,
            startDeflator,
            capture,
          ),
          netDelivered: netRequired,
          surplusSaved: saveSurplus(flows.spendableIncome - incomeTowardsSpending),
          failurePotSnapshot: [],
        };

    if (!fundingShortfall) {
      growPots(year, historyIndex, capture);
    }

    const inflation = realizeInflation(historyIndex);
    const fees = hasFees && !fundingShortfall && total > 0 ? chargeFees(year, capture) : 0;
    const endDeflator = deflate ? 1 / cumulativeInflation : 1;

    if (capture !== null) {
      recordCapturedYear(
        {
          year,
          startDeflator,
          endDeflator,
          yearStartTotal,
          contributions: contributionsThisYear,
          withdrawalTaken: funded.withdrawalTaken,
          netDelivered: funded.netDelivered,
          grossIncome: flows.grossIncome,
          incomeTax: flows.incomeTax,
          plannedSpending: incomeTowardsSpending + netRequired,
          incomeTowardsSpending,
          unspentIncome: flows.spendableIncome - incomeTowardsSpending,
          surplusSaved: funded.surplusSaved,
          inflation,
          ruleExplanation: decision.explanation,
          minimumApplied,
          fees,
          fundingShortfall,
          failurePotSnapshot: funded.failurePotSnapshot,
        },
        capture,
      );
    }

    itemAt(balancesByYear, year)[simulationIndex] = toSafeAmount(total * endDeflator);
  };

  const captureTail = (year: number) => {
    const frozenDeflator = deflate ? 1 / cumulativeInflation : 1;
    const emitFrozen = (value: number) => emit(value, frozenDeflator);

    const {
      grossIncome: tailGrossIncome,
      incomeTax: tailIncomeTax,
      spendableIncome: tailSpendableIncome,
    } = settleYearFlows(year, cumulativeInflation, false);

    const tailTotalPlanned = itemAt(plannedTodayByYear, year) * cumulativeInflation;
    const tailIncomeTowardsSpending = Math.min(tailSpendableIncome, tailTotalPlanned);
    const tailPotFundedPlan = tailTotalPlanned - tailIncomeTowardsSpending;

    const tailAdjustedPlan =
      rule.type !== "none" && minimumSpending > 0 && tailPotFundedPlan > 0
        ? Math.max(
            tailPotFundedPlan * adjustmentFactor,
            minimumSpending * cumulativeInflation - tailIncomeTowardsSpending,
          )
        : tailPotFundedPlan * adjustmentFactor;

    runDetail.push({
      year,
      afterDepletion: true,
      startBalance: 0,
      plannedSpending: emitFrozen(tailIncomeTowardsSpending + Math.max(0, tailAdjustedPlan)),
      spent: emitFrozen(tailIncomeTowardsSpending),
      withdrawal: 0,
      growth: 0,
      endBalance: 0,
      potBalances: zeros(potCount),
      potStartBalances: zeros(potCount),
      inflation: null,
      income: emitFrozen(tailGrossIncome),
      incomeAmounts: Array.from(yearIncomeGross, (gross) => emitFrozen(gross)),
      incomeTax: emitFrozen(tailIncomeTax),
      unspentIncome: emitFrozen(tailSpendableIncome - tailIncomeTowardsSpending),
      surplusSaved: 0,
      contributions: 0,
      potContributions: zeros(potCount),
      contributionAmounts: zeros(contributionCount),
      potWithdrawals: zeros(potCount),
      potTaxes: zeros(potCount),
      potTaxables: zeros(potCount),
      taxPaid: 0,
      feesPaid: 0,
      potFees: zeros(potCount),
      potReturns: Array.from({ length: potCount }, (): number | null => null),
    });
  };

  const recordOutcome = (simulationIndex: number) => {
    withdrawnTotals[simulationIndex] = withdrawnSum;

    if (simulationDepletionYear !== Infinity) {
      depletionYearBySimulation[simulationIndex] = simulationDepletionYear;
    }

    if (!depleted) {
      survivedCount += 1;
    }

    if (
      simulationDepletionYear < worstDepletionYear ||
      (simulationDepletionYear === worstDepletionYear && total < worstFinalBalance)
    ) {
      worstSimIndex = simulationIndex;
      worstDepletionYear = simulationDepletionYear;
      worstFinalBalance = total;
    }
  };

  const runSimulation = (simulationIndex: number) => {
    potBalances.set(potStartBalances);
    previousReturns.fill(0);
    total = startingTotal;
    adjustmentFactor = 1;
    floorCeilingAnchorRate = 0;
    cumulativeInflation = 1;
    previousHistoryIndex = -1;
    ratchetStreak = 0;
    withdrawnSum = 0;
    depleted = false;
    simulationDepletionYear = Infinity;
    itemAt(balancesByYear, 0)[simulationIndex] = toSafeAmount(total);

    for (let year = 1; year <= horizonYears; year += 1) {
      if (!depleted) {
        simulateYear(simulationIndex, year);
      } else if (capturing && simulationIndex === captureIndex) {
        captureTail(year);
      }
    }

    recordOutcome(simulationIndex);
  };

  for (let simulationIndex = 0; simulationIndex < simulationCount; simulationIndex += 1) {
    runSimulation(simulationIndex);
  }

  const sortedByYear = balancesByYear.map((balances) => balances.toSorted());
  const finalBalances = itemAt(balancesByYear, horizonYears);
  const depletionByYear = depletionCounts.slice(1);
  let cumulativeDepleted = 0;

  const summary: MonteCarloResult = {
    successRate: survivedCount / simulationCount,
    percentileBands: sortedByYear.map((sorted, year) => percentileBandOf(year, sorted)),
    depletionHistogram: depletionByYear.map((count, index) => ({ year: index + 1, count })),
    depletionProbabilityByYear: [
      0,
      ...depletionByYear.map((count) => {
        cumulativeDepleted += count;

        return cumulativeDepleted / simulationCount;
      }),
    ],
    medianEndingBalance: Math.round(percentileOfSorted(itemAt(sortedByYear, horizonYears), 0.5)),
    medianTotalWithdrawn: Math.round(percentileOfSorted(withdrawnTotals.toSorted(), 0.5)),
    ...depletionYearsOf(depletionCounts, horizonYears, simulationCount - survivedCount),
    worstRunPath: balancesByYear.map((balances) => Math.round(itemAt(balances, worstSimIndex))),
    endingBalances: Float64Array.from(finalBalances),
    depletionYearBySimulation,
    totalWithdrawnBySimulation: withdrawnTotals,
    simulationCount,
    horizonYears,
  };

  return capturing ? { ...summary, runDetail } : summary;
};
