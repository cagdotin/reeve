import type { MonteCarloReport } from "@reeve/contract/catalog";

export const SCENARIOS = [
  { value: "all", label: "All scenarios" },
  { value: "single-worst", label: "Single worst run" },
  { value: "worst-case", label: "Worst-case scenario (5th percentile)" },
  { value: "pessimistic", label: "Pessimistic scenario (30th percentile)" },
  { value: "median", label: "Median scenario (50th percentile)" },
  { value: "optimistic", label: "Optimistic scenario (70th percentile)" },
] as const;

export type Scenario = (typeof SCENARIOS)[number]["value"];

export const scenarioNote = (scenario: Scenario, count: number): string | null =>
  ({
    all: null,
    "single-worst": `The unluckiest of all ${count} simulated runs - the one that ran out of money earliest.`,
    "worst-case": "95% of scenarios stayed above this line.",
    pessimistic: "70% of scenarios stayed above this line.",
    median: "Half of scenarios stayed above this line.",
    optimistic: "30% of scenarios stayed above this line.",
  })[scenario];

export const RUN_PERCENTILES = [
  { value: "0", label: "Worst run" },
  { value: "0.25", label: "25th percentile" },
  { value: "0.5", label: "Median run" },
  { value: "0.75", label: "75th percentile" },
  { value: "1", label: "Best run" },
] as const;

export const SORT_ORDERS = [
  { value: "worst-first", label: "Worst outcomes first" },
  { value: "best-first", label: "Best outcomes first" },
] as const;

export type SortOrder = (typeof SORT_ORDERS)[number]["value"];

const PAGE_SIZE = 20;

const placeOf = (percentile: number, count: number) => Math.round(percentile * (count - 1));

export const runAt = (rankedRuns: readonly number[], percentile: number): number =>
  rankedRuns[placeOf(percentile, rankedRuns.length)] ?? 0;

export const rankOf = (percentile: number, count: number, order: SortOrder) => {
  const place = placeOf(percentile, count);
  const rank = order === "worst-first" ? place : count - 1 - place;

  return { rank, page: Math.floor(rank / PAGE_SIZE) };
};

type Runs = Pick<
  MonteCarloReport,
  "rankedRuns" | "endingBalances" | "depletionYearBySimulation" | "totalWithdrawnBySimulation"
>;

const SURVIVED = -1;

export interface RankedRun {
  readonly rank: number;
  readonly run: number;
  readonly ending: number | null;
  readonly withdrawn: number;
  readonly outcome: string;
}

export const outcomeOf = (
  depletionYears: readonly number[],
  run: number,
  startAge: number,
): { readonly survived: boolean; readonly outcome: string } => {
  const year = depletionYears[run] ?? SURVIVED;

  return year === SURVIVED
    ? { survived: true, outcome: "Survived" }
    : { survived: false, outcome: `Ran out at age ${startAge + year - 1}` };
};

export const runsPage = (
  runs: Runs,
  options: { readonly page: number; readonly order: SortOrder; readonly startAge: number },
) => {
  const { depletionYearBySimulation, endingBalances, rankedRuns, totalWithdrawnBySimulation } =
    runs;

  const count = rankedRuns.length;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const page = Math.min(options.page, pages - 1);
  const first = page * PAGE_SIZE;
  const ordered = options.order === "worst-first" ? rankedRuns : rankedRuns.toReversed();

  const rows = ordered.slice(first, first + PAGE_SIZE).map((run, offset): RankedRun => {
    const { outcome, survived } = outcomeOf(depletionYearBySimulation, run, options.startAge);

    return {
      rank: first + offset,
      run,
      outcome,
      ending: survived ? Math.round(endingBalances[run] ?? 0) : null,
      withdrawn: Math.round(totalWithdrawnBySimulation[run] ?? 0),
    };
  });

  return {
    page,
    pages,
    rows,
    shown: `Showing ${first + 1}-${first + rows.length} of ${count} runs`,
  };
};

export const runAbout = (
  { depletionYearBySimulation, simulationCount }: MonteCarloReport,
  run: number,
  startAge: number,
): string => {
  const { outcome } = outcomeOf(depletionYearBySimulation, run, startAge);

  return `Run ${run + 1} of ${simulationCount} - ${outcome.toLowerCase()}`;
};
