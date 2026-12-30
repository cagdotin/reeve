import type { MonteCarloReport } from "@reeve/contract/catalog";
import { HISTORICAL_YEARS } from "@reeve/contract/monte-carlo";
import { tenths } from "../labels.ts";
import type { Plan } from "./plan.ts";

export type Standing = "good" | "doubtful" | "poor";

const GOOD = 0.75;

const DOUBTFUL = 0.5;

const standingOf = (rate: number): Standing => {
  if (rate >= GOOD) {
    return "good";
  }

  return rate >= DOUBTFUL ? "doubtful" : "poor";
};

type Lasting = Pick<
  MonteCarloReport,
  "horizonYears" | "medianDepletionYear" | "simulationCount" | "successRate"
>;

export const outcomeText = (report: Lasting, startAge: number) => {
  const { horizonYears, medianDepletionYear, simulationCount, successRate } = report;
  const success = `${tenths(successRate * 100)}%`;

  return {
    success,
    standing: standingOf(successRate),
    depletion: `${tenths((1 - successRate) * 100)}%`,
    typicalFailure:
      medianDepletionYear === null ? null : `Age ${startAge + medianDepletionYear - 1}`,
    summary: `In ${success} of ${simulationCount} simulated scenarios, your pot lasted until age ${startAge + horizonYears}.`,
  };
};

type Depleted = Pick<
  MonteCarloReport,
  | "depletionHistogram"
  | "earliestDepletionYear"
  | "latestDepletionYear"
  | "medianDepletionYear"
  | "simulationCount"
>;

export const depletionText = (report: Depleted, startAge: number) => {
  const { depletionHistogram, simulationCount } = report;
  const failed = depletionHistogram.reduce((sum, { count }) => sum + count, 0);
  const ageOf = (year: number | null) => startAge + (year ?? 1) - 1;

  return failed === 0
    ? null
    : {
        about: `Only the ${failed} of ${simulationCount} scenarios that ran out of money are shown here - the other ${simulationCount - failed} kept a positive balance for the full horizon.`,
        ages: `Worst case: money ran out at age ${ageOf(report.earliestDepletionYear)}. Among failures, the typical depletion age was ${ageOf(report.medianDepletionYear)}; the luckiest failure lasted until age ${ageOf(report.latestDepletionYear)}.`,
      };
};

export const HOW_IT_WORKS =
  "Each scenario replays your retirement with a different sequence of yearly investment returns. Every year, any income arrives and any contributions are paid in at the start - some of them out of that income; the income then pays for the year's spending first and the withdrawal covers the rest; anything left unspent is saved into the Surplus cash pot for later years when the plan keeps one, and otherwise leaves the plan; and then each pot grows or shrinks with that year's return. Pots with an access age stay invested but can't fund withdrawals until you reach it - if the accessible pots can't cover what a year's spending still needs, the plan counts as having run out, even if locked pots still hold money. The shaded bands show the range of outcomes across all scenarios: the darker band covers the middle half, and the lighter band covers 80% of them.";

export const SAME_RESULTS =
  "The simulation runs in reeve's engine with a fixed seed, so the same plan always gives the same results; agents can run it too, as the monte_carlo_report operation.";

const YEARS = `${HISTORICAL_YEARS.first}-${HISTORICAL_YEARS.last}`;

export const MODEL_NOTES: Readonly<Record<Plan["returnModel"], string>> = {
  normal:
    "Keep in mind this is a simplified model: returns are drawn independently each year from a normal distribution, which ignores sequence-of-returns clustering and fat tails, and fees and taxes are modeled only as accurately as the rates you enter. Treat the results as a rough guide, not a guarantee.",
  "historical-bootstrap": `Returns are actual US market years (${YEARS}, S&P 500 / 10-year Treasuries / T-bills, Damodaran data) drawn in random order for each pot's allocation mix. Each sampled year brings its own actual US inflation with it, so high-inflation markets stay high-inflation. Real crash years are included, but multi-year momentum is lost by shuffling, fees and taxes are only as accurate as the rates you enter, and US history has been unusually good, so results may be optimistic for globally diversified portfolios.`,
  "historical-block-bootstrap": `Each scenario chains together blocks of consecutive actual US market years (${YEARS}, S&P 500 / 10-year Treasuries / T-bills, Damodaran data): each year usually carries on to the next real year, and now and then jumps to a different point in history, wrapping around the end of the data. Each year brings its own actual US inflation with it. Crashes keep the years that followed them within a block, but patterns are broken where blocks join, fees and taxes are only as accurate as the rates you enter, and US history may be optimistic for globally diversified portfolios.`,
  "historical-sequence": `Each scenario replays actual US market history (${YEARS}, S&P 500 / 10-year Treasuries / T-bills, Damodaran data) starting from a different year, wrapping around the end of the data. Each replayed year brings its own actual US inflation with it. This preserves real crashes and recoveries, but there are only as many scenarios as start years, fees and taxes are only as accurate as the rates you enter, and US history may be optimistic for globally diversified portfolios.`,
};
