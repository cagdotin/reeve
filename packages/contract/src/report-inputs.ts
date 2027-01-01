import type { OperationName } from "./catalog.ts";
import type {
  ReportCondition,
  reportSettings,
  ReportType,
  TimeFrame as TimeFrameSchema,
} from "./catalog/reports.ts";
import type { Input } from "./operations.ts";
import { addMonths, currentMonth, monthOf } from "./rules.ts";

export type HeldFrame = typeof TimeFrameSchema.Type;

export type TimeFrame = Required<HeldFrame>;

const SIX_MONTHS = 6;

export const liveFrame = (months = SIX_MONTHS): TimeFrame => ({
  start: addMonths(currentMonth(), -(months - 1)),
  end: currentMonth(),
  mode: "sliding-window",
});

export const frameOf = (held: HeldFrame | undefined, fallback: TimeFrame): TimeFrame => ({
  ...fallback,
  ...held,
});

const frameInput = ({ end, mode, start }: TimeFrame) => ({
  start: monthOf(start),
  end: monthOf(end),
  mode,
});

type ReportInput<K extends OperationName> = Omit<Input<K>, "book">;

type Settings<T extends ReportType> = (typeof reportSettings)[T]["Type"];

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

export const netWorthInput = (meta: Settings<"net-worth">): ReportInput<"net_worth_report"> => ({
  ...frameFor(meta),
  interval: meta.interval ?? (meta.timeFrame?.mode === "lastMonth" ? "Weekly" : "Monthly"),
  ...filtersOf(meta),
});

export const cashFlowInput = (meta: Settings<"cash-flow">): ReportInput<"cash_flow_report"> => ({
  ...frameFor(meta),
  ...filtersOf(meta),
});

const LAST_MONTHS = { 3: "last-3-months", 6: "last-6-months", 12: "last-12-months" } as const;

const averaged = (range: Settings<"spending">["averageRange"]) => {
  if (range === undefined) {
    return LAST_MONTHS[3];
  }
  return range.mode === "last-n-months" ? LAST_MONTHS[range.months] : range.mode;
};

export const spendingInput = (meta: Settings<"spending">): ReportInput<"spending_report"> => {
  const { compare, compareTo } = meta.isLive === false ? meta : {};
  return {
    ...(compare !== undefined && { compare }),
    ...(compareTo !== undefined && { compareTo }),
    averageRange: averaged(meta.averageRange),
    ...filtersOf(meta),
  };
};

export const summaryInput = (meta: Settings<"summary">): ReportInput<"summary_report"> => {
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

export const calendarInput = (meta: Settings<"calendar">): ReportInput<"calendar_report"> => ({
  ...frameFor(meta, CALENDAR_MONTHS),
  ...filtersOf(meta),
});

const chosen = (ids: readonly string[] | undefined) =>
  ids === undefined || ids.length === 0 ? undefined : ids;

export const crossoverInput = (meta: Settings<"crossover">): ReportInput<"crossover_report"> => {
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
  meta: Settings<"budget-analysis">,
): ReportInput<"budget_analysis_report"> => ({
  ...frameFor(meta),
  showHiddenCategories: meta.showHiddenCategories ?? false,
  ...filtersOf(meta),
});

export const ALL_NODES = 100_000;

export const sankeyInput = (
  meta: Settings<"sankey">,
  fits = ALL_NODES,
): ReportInput<"sankey_report"> => {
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

export const ageOfMoneyInput = (
  meta: Settings<"age-of-money">,
): ReportInput<"age_of_money_report"> => ({
  ...frameFor(meta),
  granularity: meta.granularity ?? "monthly",
  ...filtersOf(meta),
});

export const balanceForecastInput = (
  meta: Settings<"balance-forecast">,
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

interface MonteCarloView {
  readonly todaysMoney: boolean;
  readonly captureRunDetail?: number;
}

export const monteCarloInput = (
  plan: Settings<"monte-carlo">,
  view: MonteCarloView,
): ReportInput<"monte_carlo_report"> => ({ ...plan, ...view });

export const formulaInput = ({
  formula = "=0",
  queries = {},
}: Settings<"formula">): ReportInput<"evaluate_formula"> => ({ formula, queries });
