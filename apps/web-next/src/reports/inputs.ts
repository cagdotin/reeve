import type { OperationName, ReportCondition } from "@reeve/contract/catalog";
import type { Input } from "@reeve/contract/operations";
import { frameInput, frameOf, liveFrame } from "./frames.ts";
import type { HeldFrame } from "./frames.ts";
import type {
  AgeOfMoneyMeta,
  BalanceForecastMeta,
  BudgetAnalysisMeta,
  CalendarMeta,
  CashFlowMeta,
  CrossoverMeta,
  MonteCarloMeta,
  NetWorthMeta,
  SankeyMeta,
  SpendingMeta,
  SummaryMeta,
} from "./settings.ts";

type ReportInput<K extends OperationName> = Omit<Input<K>, "book">;

export type ConditionsOp = "and" | "or";

interface Filtered {
  readonly conditions?: readonly ReportCondition[];
  readonly conditionsOp?: ConditionsOp;
}

const filtersOf = ({ conditions = [], conditionsOp = "and" }: Filtered) => ({
  conditions,
  conditionsOp,
});

interface Framed {
  readonly timeFrame?: HeldFrame;
}

const frameFor = ({ timeFrame }: Framed, months?: number) =>
  frameInput(frameOf(timeFrame, liveFrame(months)));

const CALENDAR_MONTHS = 3;

const CROSSOVER_MONTHS = 12;

export const calendarFrame = () => liveFrame(CALENDAR_MONTHS);

export const crossoverFrame = () => liveFrame(CROSSOVER_MONTHS);

export const netWorthInput = (meta: NetWorthMeta): ReportInput<"net_worth_report"> => ({
  ...frameFor(meta),
  interval: meta.interval ?? (meta.timeFrame?.mode === "lastMonth" ? "Weekly" : "Monthly"),
  ...filtersOf(meta),
});

export const cashFlowInput = (meta: CashFlowMeta): ReportInput<"cash_flow_report"> => ({
  ...frameFor(meta),
  ...filtersOf(meta),
});

const LAST_MONTHS = { 3: "last-3-months", 6: "last-6-months", 12: "last-12-months" } as const;

const averaged = (range: SpendingMeta["averageRange"]) => {
  if (range === undefined) {
    return LAST_MONTHS[3];
  }

  return range.mode === "last-n-months" ? LAST_MONTHS[range.months] : range.mode;
};

export const spendingInput = (meta: SpendingMeta): ReportInput<"spending_report"> => {
  const { compare, compareTo } = meta.isLive === false ? meta : {};

  return {
    ...(compare !== undefined && { compare }),
    ...(compareTo !== undefined && { compareTo }),
    averageRange: averaged(meta.averageRange),
    ...filtersOf(meta),
  };
};

export const summaryInput = (meta: SummaryMeta): ReportInput<"summary_report"> => {
  const { type, ...divisor } = meta.content ?? { type: "sum" };
  const input = { ...frameFor(meta), content: type, ...filtersOf(meta) };

  return type === "percentage"
    ? {
        ...input,
        divisorConditions: divisor.divisorConditions ?? [],
        divisorConditionsOp: divisor.divisorConditionsOp ?? "and",
        divisorAllTimeDateRange: divisor.divisorAllTimeDateRange ?? false,
      }
    : input;
};

export const calendarInput = (meta: CalendarMeta): ReportInput<"calendar_report"> => ({
  ...frameFor(meta, CALENDAR_MONTHS),
  ...filtersOf(meta),
});

const chosen = (ids: readonly string[] | undefined) =>
  ids === undefined || ids.length === 0 ? undefined : ids;

export const crossoverInput = (meta: CrossoverMeta): ReportInput<"crossover_report"> => {
  const {
    estimatedReturn,
    expectedContribution,
    expenseAdjustmentFactor,
    projectionType = "hampel",
    safeWithdrawalRate = 0.04,
  } = meta;

  const expenseCategories = chosen(meta.expenseCategoryIds);
  const accounts = chosen(meta.incomeAccountIds);

  return {
    ...frameFor(meta, CROSSOVER_MONTHS),
    ...(expenseCategories !== undefined && { expenseCategories }),
    ...(accounts !== undefined && { accounts }),
    ...(estimatedReturn !== undefined && { estimatedReturn }),
    ...(expectedContribution !== undefined && { expectedContribution }),
    ...(expenseAdjustmentFactor !== undefined && { expenseAdjustmentFactor }),
    projectionType,
    safeWithdrawalRate,
  };
};

export const budgetAnalysisInput = (
  meta: BudgetAnalysisMeta,
): ReportInput<"budget_analysis_report"> => ({
  ...frameFor(meta),
  showHiddenCategories: meta.showHiddenCategories ?? false,
  ...filtersOf(meta),
});

export const ALL_NODES = 100_000;

const NODE_HEIGHT = 35;

export const nodesThatFit = (height: number) => Math.max(2, Math.floor(height / NODE_HEIGHT));

export const sankeyInput = (meta: SankeyMeta, fits = ALL_NODES): ReportInput<"sankey_report"> => {
  const { layerFrom, layerTo } = meta;

  return {
    ...frameFor(meta),
    view: meta.mode ?? "spent",
    topN: Math.min(meta.topNcategories ?? 15, fits),
    categorySort: meta.categorySort ?? "per-group",
    groupAccounts: meta.groupAccounts ?? false,
    showTransfers: meta.showTransfers ?? false,
    ...(layerFrom !== undefined && layerTo !== undefined && { layerFrom, layerTo }),
    ...filtersOf(meta),
  };
};

export const ageOfMoneyInput = (meta: AgeOfMoneyMeta): ReportInput<"age_of_money_report"> => ({
  ...frameFor(meta),
  granularity: meta.granularity ?? "monthly",
  ...filtersOf(meta),
});

export const balanceForecastInput = (
  meta: BalanceForecastMeta,
  tracking: boolean,
): ReportInput<"balance_forecast_report"> => {
  const start = meta.timeFrame?.start ?? meta.startDate;
  const end = meta.timeFrame?.end ?? meta.endDate;
  const { accounts, series = [] } = meta;

  return {
    ...(start !== undefined && { start }),
    ...(end !== undefined && { end }),
    mode: meta.timeFrame?.mode ?? "static",
    granularity: meta.granularity ?? "Monthly",
    source: meta.source === "tracking-budget" && tracking ? "tracking-budget" : "schedules",
    ...(accounts !== undefined && { accounts }),
    ...filtersOf(meta),
    ...(series.length > 0 && { series }),
  };
};

export interface MonteCarloView {
  readonly todaysMoney: boolean;
  readonly captureRunDetail?: number;
}

export const monteCarloInput = (
  plan: MonteCarloMeta,
  view: MonteCarloView,
): ReportInput<"monte_carlo_report"> => ({ ...plan, ...view });
