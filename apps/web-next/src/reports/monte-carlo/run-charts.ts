import {
  getActiveSpendingPhase,
  getMonteCarloSurplusPotLabel,
  resolveSpendingPhases,
} from "@reeve/contract/monte-carlo";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";
import { contributionLabel, incomeLabel, phaseLabel, potLabel, words } from "./plan.ts";
import type { Plan } from "./plan.ts";
import type { RunRow } from "./run-detail.ts";

export interface FlowSeries {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly values: readonly number[];
}

export interface FlowGroup {
  readonly key: string;
  readonly heading: string;
  readonly series: readonly FlowSeries[];
  readonly listed: boolean;
}

export interface RunYear {
  readonly age: number;
  readonly afterDepletion: boolean;
  readonly unspentIncome: number;
}

const HUES = 7;

const fromStart = (index: number) => seriesColor(index % HUES);

const fromEnd = (index: number) => seriesColor(HUES - 1 - (index % HUES));

const ageIn = ({ currentAge }: Plan, { year }: RunRow) => currentAge + year - 1;

const listed = (key: string, heading: string, series: readonly FlowSeries[]): FlowGroup[] =>
  series.length === 0 ? [] : [{ key, heading, series, listed: true }];

const alone = (key: string, heading: string, series: readonly FlowSeries[]): FlowGroup[] =>
  series.length === 0 ? [] : [{ key, heading, series, listed: false }];

const moved = ({ values }: FlowSeries) => values.some((value) => value !== 0);

const out = (amount: number) => (amount > 0 ? -amount : 0);

export const runCashflow = (rows: readonly RunRow[], plan: Plan) => {
  const { contributions, incomeStreams, pots, spendingPhases } = plan;
  const phases = resolveSpendingPhases(spendingPhases);
  const active = rows.map((row) => getActiveSpendingPhase(phases, ageIn(plan, row)));

  const withdrawals = pots.map((_, index): FlowSeries => ({
    key: `pot${index}`,
    label: potLabel(pots, index),
    color: fromStart(index),
    values: rows.map((row) => row.potWithdrawals[index] ?? 0),
  }));

  const income = incomeStreams
    .map((stream, index): FlowSeries => ({
      key: `income${index}`,
      label: incomeLabel(stream, index),
      color: fromStart(pots.length + index),
      values: rows.map((row) => row.incomeAmounts[index] ?? 0),
    }))
    .filter(moved);

  const spending = phases.map((phase, index): FlowSeries => ({
    key: `phase${index}`,
    label: phaseLabel(phase, Math.max(0, spendingPhases.indexOf(phase))),
    color: fromEnd(index),
    values: rows.map((row, at) => (active[at] === phase ? out(row.plannedSpending) : 0)),
  }));

  const tax = [
    {
      key: "tax",
      label: "Tax",
      color: CHROME.out,
      values: rows.map((row) => out(row.taxPaid + row.incomeTax)),
    },
  ].filter(moved);

  const paidIn = contributions
    .map((contribution, index): FlowSeries => ({
      key: `contribution${index}`,
      label: contributionLabel(contribution, index),
      color: fromEnd(phases.length + index),
      values: rows.map((row) => out(row.contributionAmounts[index] ?? 0)),
    }))
    .filter(moved);

  const saved = [
    {
      key: "surplus",
      label: `Saved into ${getMonteCarloSurplusPotLabel(pots, words)}`,
      color: fromEnd(phases.length + contributions.length),
      values: rows.map((row) => out(row.surplusSaved)),
    },
  ].filter(moved);

  return {
    years: rows.map((row): RunYear => ({
      age: ageIn(plan, row),
      afterDepletion: row.afterDepletion === true,
      unspentIncome: row.surplusSaved > 0 ? 0 : row.unspentIncome,
    })),
    inflow: [...withdrawals, ...income],
    outflow: [...spending, ...tax, ...paidIn, ...saved],
    unfunded: new Set(spending.map(({ key }) => key)),
    groups: [
      ...listed("withdrawals", "Withdrawals", withdrawals),
      ...listed("income", "Income", income),
      ...alone("tax", "Tax", tax),
      ...listed("spending", "Spending", spending),
      ...listed("contributions", "Contributions", paidIn),
      ...alone("surplus", "Saved", saved),
    ],
  };
};

export const runPotBalances = (rows: readonly RunRow[], plan: Plan) => {
  const series = plan.pots.map((_, index): FlowSeries => ({
    key: `pot${index}`,
    label: potLabel(plan.pots, index),
    color: fromStart(index),
    values: rows.map((row) => row.potBalances[index] ?? 0),
  }));

  return {
    years: rows.map((row): RunYear => ({
      age: ageIn(plan, row),
      afterDepletion: row.afterDepletion === true,
      unspentIncome: 0,
    })),
    series,
    groups: listed("pots", "Total", series),
  };
};

export const yearGroups = (
  groups: readonly FlowGroup[],
  at: number,
  { zeros }: { readonly zeros: boolean },
) =>
  groups.flatMap(({ series, ...group }) => {
    const members = series.flatMap(({ color, key, label, values }) => {
      const value = values[at] ?? 0;

      return zeros || value !== 0 ? [{ key, label, color, value }] : [];
    });

    return members.length === 0
      ? []
      : [{ ...group, members, total: members.reduce((sum, { value }) => sum + value, 0) }];
  });
