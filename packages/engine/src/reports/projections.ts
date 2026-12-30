import type { projections } from "@reeve/contract/catalog";
import type { DomainHandlers } from "../handler.ts";
import { balanceForecastReport } from "./balance-forecast.ts";
import { monteCarloReport } from "./monte-carlo.ts";
import type { MonteCarloInput } from "./monte-carlo.ts";

export const projectionHandlers = {
  balance_forecast_report: (book, input) => balanceForecastReport(book, input),
  monte_carlo_report: (book, input) => monteCarloReport(book, input as MonteCarloInput),
} satisfies DomainHandlers<typeof projections>;
