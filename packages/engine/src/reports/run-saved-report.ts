import type { ReportRun, SavedReportDefinition } from "@reeve/contract/catalog";
import {
  ageOfMoneyInput,
  balanceForecastInput,
  budgetAnalysisInput,
  calendarInput,
  cashFlowInput,
  crossoverInput,
  formulaInput,
  monteCarloInput,
  netWorthInput,
  sankeyInput,
  spendingInput,
  summaryInput,
} from "@reeve/contract/report-inputs";
import { scopeShown } from "@reeve/contract/rules";
import { Match } from "effect";
import { invalid, readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import type { BookInput } from "../handler.ts";
import { ageOfMoneyReport } from "./age-of-money.ts";
import { balanceForecastReport } from "./balance-forecast.ts";
import { budgetAnalysisReport } from "./budget-analysis.ts";
import { calendarReport } from "./calendar.ts";
import { cashFlowReport } from "./cash-flow.ts";
import { crossoverReport } from "./crossover.ts";
import { DEFAULT_DEFINITION, runCustomReport } from "./custom.ts";
import { widgetOf } from "./dashboard.ts";
import { evaluateFormula } from "./formula.ts";
import { monteCarloReport } from "./monte-carlo.ts";
import { netWorthReport } from "./net-worth.ts";
import { sankeyReport } from "./sankey.ts";
import { savedReportOf } from "./saved-reports.ts";
import { spendingReport } from "./spending.ts";
import { summaryReport } from "./summary.ts";
import type { Widget } from "./types.ts";
import { reportLabels } from "./widget-config.ts";

interface Found {
  readonly name: string;
  readonly definition: SavedReportDefinition;
  readonly placed: Widget["config"];
}

const UNAVAILABLE: Record<Exclude<Widget["availability"], "available">, string> = {
  "missing-report": "The report this widget showed was deleted",
  unsupported: "This widget cannot be shown in reeve",
  "invalid-config": "This widget's settings cannot be read",
};

const ofWidget = (book: Book, id: string): Found => {
  const { availability, config, definition, type } = widgetOf(book, id);
  if (availability !== "available") {
    return invalid(UNAVAILABLE[availability]);
  }
  if (definition === null) {
    return invalid(`A ${type} widget shows no report`);
  }
  const title = config?.title ?? "";
  return { name: title === "" ? reportLabels[definition.type] : title, definition, placed: config };
};

const find = (book: Book, { report, widget }: BookInput<"run_saved_report">): Found => {
  if (report !== undefined && widget === undefined) {
    const { definition, name } = savedReportOf(book, report);
    return { name, definition, placed: null };
  }
  return widget !== undefined && report === undefined
    ? ofWidget(book, widget)
    : invalid("Give a saved report's id or a widget's, and only one of them");
};

export const runSavedReport = (book: Book, asked: BookInput<"run_saved_report">): ReportRun => {
  const { definition, name, placed } = find(book, asked);
  const scope = scopeShown(definition, placed);
  const scoped = scope === null ? {} : { scope };
  return Match.value(definition).pipe(
    Match.discriminatorsExhaustive("type")({
      "net-worth": ({ type, settings }): ReportRun => {
        const input = { ...netWorthInput(settings), ...scoped };
        const result = netWorthReport(book, input);
        return { type, name, settings, scope, operation: "net_worth_report", input, result };
      },
      "cash-flow": ({ type, settings }): ReportRun => {
        const input = { ...cashFlowInput(settings), ...scoped };
        const result = cashFlowReport(book, input);
        return { type, name, settings, scope, operation: "cash_flow_report", input, result };
      },
      spending: ({ type, settings }): ReportRun => {
        const input = { ...spendingInput(settings), ...scoped };
        const result = spendingReport(book, input);
        return { type, name, settings, scope, operation: "spending_report", input, result };
      },
      summary: ({ type, settings }): ReportRun => {
        const input = { ...summaryInput(settings), ...scoped };
        const result = summaryReport(book, input);
        return { type, name, settings, scope, operation: "summary_report", input, result };
      },
      calendar: ({ type, settings }): ReportRun => {
        const input = { ...calendarInput(settings), ...scoped };
        const result = calendarReport(book, input);
        return { type, name, settings, scope, operation: "calendar_report", input, result };
      },
      crossover: ({ type, settings }): ReportRun => {
        const input = crossoverInput(settings);
        const result = crossoverReport(book, input);
        return { type, name, settings, scope, operation: "crossover_report", input, result };
      },
      "budget-analysis": ({ type, settings }): ReportRun => {
        const input = budgetAnalysisInput(settings);
        const result = budgetAnalysisReport(book, input);
        return { type, name, settings, scope, operation: "budget_analysis_report", input, result };
      },
      sankey: ({ type, settings }): ReportRun => {
        const input = sankeyInput(settings);
        const result = sankeyReport(book, input);
        return { type, name, settings, scope, operation: "sankey_report", input, result };
      },
      "age-of-money": ({ type, settings }): ReportRun => {
        const input = { ...ageOfMoneyInput(settings), ...scoped };
        const result = ageOfMoneyReport(book, input);
        return { type, name, settings, scope, operation: "age_of_money_report", input, result };
      },
      "balance-forecast": ({ type, settings }): ReportRun => {
        const isTracking = readSettings(book.db).budgetType === "tracking";
        const input = { ...balanceForecastInput(settings, isTracking), ...scoped };
        const result = balanceForecastReport(book, input);
        return { type, name, settings, scope, operation: "balance_forecast_report", input, result };
      },
      formula: ({ type, settings }): ReportRun => {
        const input = formulaInput(settings);
        const result = evaluateFormula(book, input);
        return { type, name, settings, scope, operation: "evaluate_formula", input, result };
      },
      custom: ({ type, settings }): ReportRun => {
        const complete = { ...DEFAULT_DEFINITION(), ...settings };
        const input = { ...complete, ...scoped };
        const result = runCustomReport(book, complete, scope ?? undefined);
        return { type, name, settings, scope, operation: "run_custom_report", input, result };
      },
      "monte-carlo": ({ type, settings }): ReportRun => {
        const input = monteCarloInput(settings, { todaysMoney: true });
        const result = monteCarloReport(book, input);
        return { type, name, settings, scope, operation: "monte_carlo_report", input, result };
      },
    }),
  );
};
