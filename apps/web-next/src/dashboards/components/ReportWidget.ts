import { AccountScope, SavedReport } from "@reeve/contract/catalog";
import { Layer, Match, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { AgeOfMoneyReport } from "#reports/queries/AgeOfMoneyReport";
import { BalanceForecastReport } from "#reports/queries/BalanceForecastReport";
import { BudgetAnalysisReport } from "#reports/queries/BudgetAnalysisReport";
import { CalendarReport } from "#reports/queries/CalendarReport";
import { CashFlowReport } from "#reports/queries/CashFlowReport";
import { CrossoverReport } from "#reports/queries/CrossoverReport";
import { EvaluateFormula } from "#reports/queries/EvaluateFormula";
import { MonteCarloReport } from "#reports/queries/MonteCarloReport";
import { NetWorthReport } from "#reports/queries/NetWorthReport";
import { RunCustomReport } from "#reports/queries/RunCustomReport";
import { SankeyReport } from "#reports/queries/SankeyReport";
import { SpendingReport } from "#reports/queries/SpendingReport";
import { SummaryReport } from "#reports/queries/SummaryReport";
import { AgeOfMoneyBody } from "./reports/AgeOfMoneyBody.ts";
import { BalanceForecastBody } from "./reports/BalanceForecastBody.ts";
import { BudgetAnalysisBody } from "./reports/BudgetAnalysisBody.ts";
import { CalendarBody } from "./reports/CalendarBody.ts";
import { CashFlowBody } from "./reports/CashFlowBody.ts";
import { CrossoverBody } from "./reports/CrossoverBody.ts";
import { CustomBody } from "./reports/CustomBody.ts";
import { FormulaBody } from "./reports/FormulaBody.ts";
import { MonteCarloBody } from "./reports/MonteCarloBody.ts";
import { NetWorthBody } from "./reports/NetWorthBody.ts";
import { SankeyBody } from "./reports/SankeyBody.ts";
import { SpendingBody } from "./reports/SpendingBody.ts";
import { SummaryBody } from "./reports/SummaryBody.ts";
import { TargetSchema } from "./widget-result.ts";

const SUMMARY_SIZE = 20;

const FORMULA_SIZE = 28;

export const ReportWidgetNoDeps = Html.component({
  name: "ReportWidget",
  props: Schema.Struct({
    report: SavedReport,
    fontSize: Schema.optional(Schema.Finite),
    scope: Schema.optional(AccountScope),
    target: Schema.NullOr(TargetSchema),
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { fontSize, report, scope, target } = h.props;
    const shown = { scope, target };

    return Match.value(report.definition).pipe(
      Match.discriminatorsExhaustive("type")({
        "net-worth": ({ settings }) => NetWorthBody(h, { props: { settings, ...shown } }),
        "cash-flow": ({ settings }) => CashFlowBody(h, { props: { settings, ...shown } }),
        spending: ({ settings }) => SpendingBody(h, { props: { settings, ...shown } }),
        summary: ({ settings }) =>
          SummaryBody(h, { props: { settings, ...shown, fontSize: fontSize ?? SUMMARY_SIZE } }),
        calendar: ({ settings }) => CalendarBody(h, { props: { settings, ...shown } }),
        crossover: ({ settings }) => CrossoverBody(h, { props: { settings, ...shown } }),
        "budget-analysis": ({ settings }) =>
          BudgetAnalysisBody(h, { props: { settings, ...shown } }),
        sankey: ({ settings }) => SankeyBody(h, { props: { settings, ...shown } }),
        "age-of-money": ({ settings }) => AgeOfMoneyBody(h, { props: { settings, ...shown } }),
        "balance-forecast": ({ settings }) =>
          BalanceForecastBody(h, { props: { settings, ...shown } }),
        formula: ({ settings }) =>
          FormulaBody(h, { props: { settings, ...shown, fontSize: fontSize ?? FORMULA_SIZE } }),
        custom: ({ settings }) =>
          CustomBody(h, { props: { settings, ...shown, report: report.id } }),
        "monte-carlo": ({ settings }) => MonteCarloBody(h, { props: { settings, ...shown } }),
      }),
    );
  },
});

const reportsLayer = Layer.mergeAll(
  AgeOfMoneyReport.layer,
  BalanceForecastReport.layer,
  BudgetAnalysisReport.layer,
  CalendarReport.layer,
  CashFlowReport.layer,
  CrossoverReport.layer,
  EvaluateFormula.layer,
  MonteCarloReport.layer,
  NetWorthReport.layer,
  RunCustomReport.layer,
  SankeyReport.layer,
  SpendingReport.layer,
  SummaryReport.layer,
);

export const ReportWidget = ReportWidgetNoDeps.pipe(Component.provide(reportsLayer));
