import { reportSettings } from "@reeve/contract/catalog";
import { Schema } from "effect";

const name = Schema.optionalKey(Schema.String);

export const NetWorthSettings = Schema.Struct({ ...reportSettings["net-worth"].fields, name });

export const CashFlowSettings = Schema.Struct({ ...reportSettings["cash-flow"].fields, name });

export const SpendingSettings = Schema.Struct({ ...reportSettings.spending.fields, name });

export const SummarySettings = Schema.Struct({ ...reportSettings.summary.fields, name });

export const CalendarSettings = Schema.Struct({ ...reportSettings.calendar.fields, name });

export const CrossoverSettings = Schema.Struct({ ...reportSettings.crossover.fields, name });

export const BudgetAnalysisSettings = Schema.Struct({
  ...reportSettings["budget-analysis"].fields,
  name,
});

export const SankeySettings = Schema.Struct({ ...reportSettings.sankey.fields, name });

export const AgeOfMoneySettings = Schema.Struct({
  ...reportSettings["age-of-money"].fields,
  name,
});

export const BalanceForecastSettings = Schema.Struct({
  ...reportSettings["balance-forecast"].fields,
  name,
});

export type NetWorthMeta = typeof NetWorthSettings.Type;

export type CashFlowMeta = typeof CashFlowSettings.Type;

export type SpendingMeta = typeof SpendingSettings.Type;

export type SummaryMeta = typeof SummarySettings.Type;

export type CalendarMeta = typeof CalendarSettings.Type;

export type CrossoverMeta = typeof CrossoverSettings.Type;

export type BudgetAnalysisMeta = typeof BudgetAnalysisSettings.Type;

export type SankeyMeta = typeof SankeySettings.Type;

export type AgeOfMoneyMeta = typeof AgeOfMoneySettings.Type;

export type BalanceForecastMeta = typeof BalanceForecastSettings.Type;

export type ForecastLine = NonNullable<BalanceForecastMeta["series"]>[number];

export type MonteCarloMeta = typeof MonteCarloSettings.Type;

export const MonteCarloSettings = reportSettings["monte-carlo"];

export type FormulaMeta = typeof FormulaSettings.Type;

export const FormulaSettings = reportSettings.formula;
