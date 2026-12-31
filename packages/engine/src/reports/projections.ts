import type { projections } from "@reeve/contract/catalog";
import type { DomainHandlers } from "../handler.ts";
import { balanceForecastReport } from "./balance-forecast.ts";
import { monteCarloReport } from "./monte-carlo.ts";

export const projectionHandlers = {
  balance_forecast_report: balanceForecastReport,
  monte_carlo_report: monteCarloReport,
} satisfies DomainHandlers<typeof projections>;
