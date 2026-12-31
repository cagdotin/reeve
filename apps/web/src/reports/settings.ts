import { reportSettings } from "@reeve/contract/catalog";
import { Schema } from "effect";

const named = <Fields extends Schema.Struct.Fields>({ fields }: Schema.Struct<Fields>) =>
  Schema.Struct({ ...fields, name: Schema.optionalKey(Schema.String) });

export const NetWorthSettings = named(reportSettings["net-worth"]);
export const CashFlowSettings = named(reportSettings["cash-flow"]);
export const SpendingSettings = named(reportSettings.spending);
export const SummarySettings = named(reportSettings.summary);
export const CalendarSettings = named(reportSettings.calendar);
export const CrossoverSettings = named(reportSettings.crossover);
export const BudgetAnalysisSettings = named(reportSettings["budget-analysis"]);
export const SankeySettings = named(reportSettings.sankey);
export const AgeOfMoneySettings = named(reportSettings["age-of-money"]);
export const BalanceForecastSettings = named(reportSettings["balance-forecast"]);
export const MonteCarloSettings = reportSettings["monte-carlo"];
export const FormulaSettings = reportSettings.formula;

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
export type MonteCarloMeta = typeof MonteCarloSettings.Type;
export type FormulaMeta = typeof FormulaSettings.Type;
export type ForecastLine = NonNullable<BalanceForecastMeta["series"]>[number];
