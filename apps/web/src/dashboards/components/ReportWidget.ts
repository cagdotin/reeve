import { AccountScope, SavedReport } from "@reeve/contract/catalog";
import { Match, Schema } from "effect";
import { Html } from "effect/ui/html";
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

export const ReportWidget = Html.component({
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
