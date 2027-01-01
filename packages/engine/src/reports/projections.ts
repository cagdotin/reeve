import type { projections, reportRuns } from "@reeve/contract/catalog";
import type { DomainHandlers } from "../handler.ts";
import { balanceForecastReport } from "./balance-forecast.ts";
import { monteCarloReport } from "./monte-carlo.ts";
import { runSavedReport } from "./run-saved-report.ts";

export const projectionHandlers = {
  balance_forecast_report: balanceForecastReport,
  monte_carlo_report: monteCarloReport,
  run_saved_report: runSavedReport,
} satisfies DomainHandlers<typeof projections & typeof reportRuns>;
