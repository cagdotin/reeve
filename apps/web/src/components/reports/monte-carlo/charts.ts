import {
  getActiveSpendingPhase,
  getMonteCarloPotLabel,
  getMonteCarloSurplusPotLabel,
  resolveSpendingPhases,
} from "@reeve/contract/monte-carlo";
import type {
  MonteCarloContribution,
  MonteCarloIncomeStream,
  MonteCarloPot,
  MonteCarloRunDetailRow,
  MonteCarloSpendingPhase,
} from "@reeve/contract/monte-carlo";
import { present } from "../../../lib/present.ts";

export type Translate = (key: string, options?: Record<string, unknown>) => string;

export const interpolate: Translate = (key, options) =>
  key.replaceAll(/\{\{\w+\}\}/gu, (placeholder) => String(options?.[placeholder.slice(2, -2)]));

export interface MonteCarloColors {
  readonly series: readonly string[];
  readonly negative: string;
}

export const getMonteCarloPotColor = (colors: MonteCarloColors, potIndex: number): string =>
  present(colors.series[potIndex % colors.series.length]);

export type MonteCarloCashflowSeriesKind =
  | "pot"
  | "income"
  | "phase"
  | "tax"
  | "contribution"
  | "surplus";

export interface MonteCarloCashflowSeries {
  key: string;
  kind: MonteCarloCashflowSeriesKind;
  label: string;
  color: string;
}

export interface MonteCarloCashflowTooltipGroup {
  key: string;
  heading: string;
  series: MonteCarloCashflowSeries[];
  listMembers: boolean;
}

export interface MonteCarloCashflowDataPoint {
  year: number;
  age: number;
  afterDepletion: boolean;
  unspentIncome: number;
  amounts: Record<string, number>;
}

export interface MonteCarloCashflowChart {
  data: MonteCarloCashflowDataPoint[];
  inflowSeries: MonteCarloCashflowSeries[];
  outflowSeries: MonteCarloCashflowSeries[];
  tooltipGroups: MonteCarloCashflowTooltipGroup[];
  stackExtents: number[];
}

interface BuildMonteCarloCashflowChartInput {
  rows: MonteCarloRunDetailRow[];
  pots: MonteCarloPot[];
  contributions: MonteCarloContribution[];
  incomeStreams: MonteCarloIncomeStream[];
  spendingPhases: MonteCarloSpendingPhase[];
  startAge: number;
  colors: MonteCarloColors;
  translate: Translate;
}

const seriesKey = (kind: MonteCarloCashflowSeriesKind, index: number) => `${kind}${index}`;

export const buildMonteCarloCashflowChart = ({
  rows,
  pots,
  contributions,
  incomeStreams,
  spendingPhases,
  startAge,
  colors,
  translate,
}: BuildMonteCarloCashflowChartInput): MonteCarloCashflowChart => {
  const colorScale = colors.series;
  const phases = resolveSpendingPhases(spendingPhases);
  const hasTax = rows.some((row) => row.taxPaid !== 0 || row.incomeTax !== 0);

  const inflowColor = (index: number) => present(colorScale[index % colorScale.length]);

  const outflowColor = (index: number) =>
    present(colorScale[colorScale.length - 1 - (index % colorScale.length)]);

  const potSeries: MonteCarloCashflowSeries[] = pots.map((_, potIndex) => ({
    key: seriesKey("pot", potIndex),
    kind: "pot",
    label: getMonteCarloPotLabel(pots, potIndex, translate),
    color: getMonteCarloPotColor(colors, potIndex),
  }));

  const incomeSeries: MonteCarloCashflowSeries[] = incomeStreams.flatMap(
    (incomeStream, incomeIndex) =>
      rows.some((row) => (row.incomeAmounts[incomeIndex] ?? 0) !== 0)
        ? [
            {
              key: seriesKey("income", incomeIndex),
              kind: "income",
              label:
                incomeStream.name || translate("Income {{number}}", { number: incomeIndex + 1 }),
              color: inflowColor(pots.length + incomeIndex),
            } satisfies MonteCarloCashflowSeries,
          ]
        : [],
  );

  const phaseSeries: MonteCarloCashflowSeries[] = phases.map((phase, phaseIndex) => {
    const configuredIndex = spendingPhases.indexOf(phase);

    return {
      key: seriesKey("phase", phaseIndex),
      kind: "phase",
      label:
        phase.name ||
        translate("Phase {{number}}", {
          number: configuredIndex === -1 ? 1 : configuredIndex + 1,
        }),
      color: outflowColor(phaseIndex),
    };
  });

  const taxSeries: MonteCarloCashflowSeries = {
    key: seriesKey("tax", 0),
    kind: "tax",
    label: translate("Tax"),
    color: colors.negative,
  };

  const contributionSeries: MonteCarloCashflowSeries[] = contributions.flatMap(
    (contribution, contributionIndex) =>
      rows.some((row) => (row.contributionAmounts[contributionIndex] ?? 0) !== 0)
        ? [
            {
              key: seriesKey("contribution", contributionIndex),
              kind: "contribution",
              label:
                contribution.name ||
                translate("Contribution {{number}}", { number: contributionIndex + 1 }),
              color: outflowColor(phases.length + contributionIndex),
            } satisfies MonteCarloCashflowSeries,
          ]
        : [],
  );

  const hasSurplus = rows.some((row) => row.surplusSaved > 0);

  const surplusSeries: MonteCarloCashflowSeries = {
    key: seriesKey("surplus", 0),
    kind: "surplus",
    label: translate("Saved into {{pot}}", {
      pot: getMonteCarloSurplusPotLabel(pots, translate),
    }),
    color: outflowColor(phases.length + contributions.length),
  };

  const inflowSeries = [...potSeries, ...incomeSeries];

  const outflowSeries = [
    ...phaseSeries,
    ...(hasTax ? [taxSeries] : []),
    ...contributionSeries,
    ...(hasSurplus ? [surplusSeries] : []),
  ];

  const tooltipGroups: MonteCarloCashflowTooltipGroup[] = [
    {
      key: "withdrawals",
      heading: translate("Withdrawals"),
      series: potSeries,
      listMembers: true,
    },
    ...(incomeSeries.length > 0
      ? [{ key: "income", heading: translate("Income"), series: incomeSeries, listMembers: true }]
      : []),
    ...(hasTax
      ? [{ key: "tax", heading: translate("Tax"), series: [taxSeries], listMembers: false }]
      : []),
    {
      key: "spending",
      heading: translate("Spending"),
      series: phaseSeries,
      listMembers: true,
    },
    ...(contributionSeries.length > 0
      ? [
          {
            key: "contributions",
            heading: translate("Contributions"),
            series: contributionSeries,
            listMembers: true,
          },
        ]
      : []),
    ...(hasSurplus
      ? [
          {
            key: "surplus",
            heading: translate("Saved"),
            series: [surplusSeries],
            listMembers: false,
          },
        ]
      : []),
  ];

  const data = rows.map((row): MonteCarloCashflowDataPoint => {
    const age = startAge + row.year - 1;
    const amounts: Record<string, number> = {};

    for (const [potIndex, series] of potSeries.entries()) {
      amounts[series.key] = row.potWithdrawals[potIndex] ?? 0;
    }

    for (const incomeIndex of incomeStreams.keys()) {
      amounts[seriesKey("income", incomeIndex)] = row.incomeAmounts[incomeIndex] ?? 0;
    }

    const activePhase = getActiveSpendingPhase(phases, age);

    for (const [phaseIndex, series] of phaseSeries.entries()) {
      amounts[series.key] = phases[phaseIndex] === activePhase ? -row.plannedSpending : 0;
    }

    if (hasTax) {
      amounts[taxSeries.key] = -(row.taxPaid + row.incomeTax);
    }

    for (const contributionIndex of contributions.keys()) {
      const deposited = row.contributionAmounts[contributionIndex] ?? 0;
      amounts[seriesKey("contribution", contributionIndex)] = deposited > 0 ? -deposited : 0;
    }

    if (hasSurplus) {
      amounts[surplusSeries.key] = row.surplusSaved > 0 ? -row.surplusSaved : 0;
    }

    return {
      year: row.year,
      age,
      afterDepletion: row.afterDepletion === true,
      unspentIncome: row.surplusSaved > 0 ? 0 : row.unspentIncome,
      amounts,
    };
  });

  const stackExtents = data.flatMap((point) => [
    sumAmounts(point, inflowSeries),
    sumAmounts(point, outflowSeries),
  ]);

  return { data, inflowSeries, outflowSeries, tooltipGroups, stackExtents };
};

const sumAmounts = (point: MonteCarloCashflowDataPoint, series: MonteCarloCashflowSeries[]) =>
  series.reduce((sum, entry) => sum + (point.amounts[entry.key] ?? 0), 0);

export interface MonteCarloPotBalancesChart {
  data: MonteCarloCashflowDataPoint[];
  series: MonteCarloCashflowSeries[];
  tooltipGroups: MonteCarloCashflowTooltipGroup[];
  totals: number[];
}

interface BuildMonteCarloPotBalancesChartInput {
  rows: MonteCarloRunDetailRow[];
  pots: MonteCarloPot[];
  startAge: number;
  colors: MonteCarloColors;
  translate: Translate;
}

export const buildMonteCarloPotBalancesChart = ({
  rows,
  pots,
  startAge,
  colors,
  translate,
}: BuildMonteCarloPotBalancesChartInput): MonteCarloPotBalancesChart => {
  const series = pots.map(
    (_, potIndex) =>
      ({
        key: `pot-${potIndex}`,
        kind: "pot",
        label: getMonteCarloPotLabel(pots, potIndex, translate),
        color: getMonteCarloPotColor(colors, potIndex),
      }) satisfies MonteCarloCashflowSeries,
  );

  const data = rows.map((row) => {
    const amounts: Record<string, number> = {};

    for (const [potIndex, potSeries] of series.entries()) {
      amounts[potSeries.key] = row.potBalances[potIndex] ?? 0;
    }

    return {
      year: row.year,
      age: startAge + row.year - 1,
      afterDepletion: row.afterDepletion === true,
      unspentIncome: 0,
      amounts,
    } satisfies MonteCarloCashflowDataPoint;
  });

  const totals = data.map((point) =>
    Object.values(point.amounts).reduce((sum, amount) => sum + amount, 0),
  );

  const tooltipGroups: MonteCarloCashflowTooltipGroup[] = [
    { key: "pots", heading: translate("Total"), series, listMembers: true },
  ];

  return { data, series, tooltipGroups, totals };
};

export type MonteCarloGraphView =
  | "all"
  | "single-worst"
  | "worst-case"
  | "pessimistic"
  | "median"
  | "optimistic";

export const GRAPH_VIEWS: readonly { value: MonteCarloGraphView; label: string }[] = [
  { value: "all", label: "All scenarios" },
  { value: "single-worst", label: "Single worst run" },
  { value: "worst-case", label: "Worst-case scenario (5th percentile)" },
  { value: "pessimistic", label: "Pessimistic scenario (30th percentile)" },
  { value: "median", label: "Median scenario (50th percentile)" },
  { value: "optimistic", label: "Optimistic scenario (70th percentile)" },
];

export const RUN_PERCENTILES: readonly { value: string; label: string }[] = [
  { value: "0", label: "Worst run" },
  { value: "0.25", label: "25th percentile" },
  { value: "0.5", label: "Median run" },
  { value: "0.75", label: "75th percentile" },
  { value: "1", label: "Best run" },
];
