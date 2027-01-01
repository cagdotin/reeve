import { Schema } from "effect";
import { Id } from "../domain.ts";
import { BookField, inBook } from "../operation.ts";
import type { Operation } from "../operation.ts";
import { projections } from "./projections.ts";
import { AccountScope, reports, reportSettings } from "./reports.ts";
import type { ReportType } from "./reports.ts";

const ReportInput = Schema.Record(Schema.String, Schema.Unknown).annotate({
  description:
    "What operation ran with, every default filled; give it back with a change to see the report another way.",
});

const run = <T extends ReportType, Name extends string, S extends Schema.Top>(
  type: T,
  operation: Name,
  { success }: { readonly success: S },
) =>
  Schema.Struct({
    type: Schema.Literal(type),
    name: Schema.String,
    settings: reportSettings[type],
    scope: Schema.NullOr(AccountScope).annotate({
      description: "The accounts it covers; null for a report that never follows accounts",
    }),
    operation: Schema.Literal(operation),
    input: ReportInput,
    result: success,
  });

const ReportRunSchema = Schema.Union([
  run("net-worth", "net_worth_report", reports.net_worth_report),
  run("cash-flow", "cash_flow_report", reports.cash_flow_report),
  run("spending", "spending_report", reports.spending_report),
  run("summary", "summary_report", reports.summary_report),
  run("calendar", "calendar_report", reports.calendar_report),
  run("crossover", "crossover_report", reports.crossover_report),
  run("budget-analysis", "budget_analysis_report", reports.budget_analysis_report),
  run("sankey", "sankey_report", reports.sankey_report),
  run("age-of-money", "age_of_money_report", reports.age_of_money_report),
  run("balance-forecast", "balance_forecast_report", projections.balance_forecast_report),
  run("formula", "evaluate_formula", reports.evaluate_formula),
  run("custom", "run_custom_report", reports.run_custom_report),
  run("monte-carlo", "monte_carlo_report", projections.monte_carlo_report),
]);

export type ReportRun = typeof ReportRunSchema.Type;

export { ReportRunSchema as ReportRun };

export const reportRuns = {
  run_saved_report: {
    description:
      "Run a saved report or a dashboard's report widget as it is set up, and read the figures its page shows: give report or widget, not both. The answer names its type, settings and accounts, and the operation and input behind it. A widget that shows no report (coming up, latest transactions, accounts) is refused.",
    readonly: true,
    input: Schema.Struct({
      book: BookField,
      report: Schema.optionalKey(Id).annotate({
        description: "A saved report's id, as list_saved_reports gives it",
      }),
      widget: Schema.optionalKey(Id).annotate({
        description: "A widget's id, as list_dashboard_pages gives it",
      }),
    }),
    success: ReportRunSchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/reports/run" },
    cli: {
      command: ["reports", "run"],
      description: "Run a saved report or a report widget",
      examples: [
        { command: "reeve reports run --widget <id>", description: "What a widget on Home shows" },
      ],
    },
  },
} satisfies Record<string, Operation>;
