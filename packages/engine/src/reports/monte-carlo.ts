import {
  getMonteCarloHorizonYears,
  monteCarloConfigFromMeta,
  rankSimulationsWorstFirst,
  runMonteCarloSimulation,
} from "@reeve/contract/monte-carlo";
import type { MonteCarloConfig, MonteCarloMeta } from "@reeve/contract/monte-carlo";
import { Schema } from "effect";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";

export interface MonteCarloInput extends MonteCarloMeta {
  readonly seed?: number | undefined;
  readonly captureRunDetail?: number | undefined;
  readonly todaysMoney?: boolean | undefined;
}

const AccountBalance = rowReader(Schema.Struct({ id: Schema.String, balance: Schema.Finite }));

const DEFAULT_SEED = 1234;

const resolveLinkedPots = (book: Book, config: MonteCarloConfig): MonteCarloConfig => {
  const linked = config.pots.flatMap((pot) => (pot.accountId === null ? [] : [pot.accountId]));

  if (linked.length === 0) {
    return config;
  }

  const balances = new Map(
    AccountBalance.all(
      book.client.prepare(
        `SELECT a.id, coalesce(sum(p.amount), 0) AS balance FROM accounts a
           LEFT JOIN postings p ON p.account_id = a.id
           WHERE a.id IN (${linked.map(() => "?").join(", ")}) GROUP BY a.id`,
      ),
      ...linked,
    ).map((row) => [row.id, row.balance]),
  );

  return {
    ...config,
    pots: config.pots.map((pot) => {
      const balance = pot.accountId === null ? undefined : balances.get(pot.accountId);

      return balance === undefined ? pot : { ...pot, startingBalance: Math.max(0, balance) };
    }),
  };
};

export const monteCarloReport = (book: Book, input: MonteCarloInput) => {
  const { seed, captureRunDetail, todaysMoney, ...meta } = input;
  const config = resolveLinkedPots(book, monteCarloConfigFromMeta(meta));

  const simulation = {
    ...config,
    horizonYears: getMonteCarloHorizonYears(config),
    seed: seed ?? DEFAULT_SEED,
    deflateToTodaysMoney: todaysMoney ?? true,
  };

  const result = runMonteCarloSimulation(
    captureRunDetail === undefined ? simulation : { ...simulation, captureRunDetail },
  );

  const report = {
    config,
    successRate: result.successRate,
    percentileBands: result.percentileBands,
    depletionHistogram: result.depletionHistogram,
    depletionProbabilityByYear: result.depletionProbabilityByYear,
    medianEndingBalance: result.medianEndingBalance,
    medianTotalWithdrawn: result.medianTotalWithdrawn,
    medianDepletionYear: result.medianDepletionYear,
    earliestDepletionYear: result.earliestDepletionYear,
    latestDepletionYear: result.latestDepletionYear,
    worstRunPath: result.worstRunPath,
    endingBalances: [...result.endingBalances],
    depletionYearBySimulation: [...result.depletionYearBySimulation],
    totalWithdrawnBySimulation: [...result.totalWithdrawnBySimulation],
    rankedRuns: rankSimulationsWorstFirst(result.endingBalances, result.depletionYearBySimulation),
    simulationCount: result.simulationCount,
    horizonYears: result.horizonYears,
  };

  return result.runDetail === undefined ? report : { ...report, runDetail: result.runDetail };
};
