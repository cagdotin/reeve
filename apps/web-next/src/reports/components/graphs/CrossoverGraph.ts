import type { Book } from "@reeve/contract";
import type { CrossoverReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { seriesRows, TooltipCard } from "@reeve/ui-next/charts/parts";
import type { LineSeries } from "@reeve/ui-next/charts/series";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";
import { intervalLabel } from "../../labels.ts";
import { GraphFrame, inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

export interface CrossoverGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: CrossoverReport;
}

const PROJECTED = "5 4";

export const crossoverSeries = ({ points }: CrossoverReport): readonly LineSeries[] => {
  const lastActual = points.findLastIndex(({ isProjection }) => !isProjection);
  const income = points.map(({ investmentIncome }) => investmentIncome);

  const expenses = points.map(({ adjustedExpenses, expenses: plain }) => adjustedExpenses ?? plain);

  const actual = (values: readonly number[]) =>
    values.map((value, index) => (index <= lastActual ? value : null));

  const projected = (values: readonly number[]) =>
    values.map((value, index) => (index >= lastActual ? value : null));

  const line = { kind: "line" } as const;

  return [
    {
      ...line,
      key: "income",
      label: "Investment income",
      color: seriesColor(0),
      values: actual(income),
    },
    {
      ...line,
      key: "expenses",
      label: "Expenses",
      color: CHROME.out,
      values: actual(expenses),
    },
    {
      ...line,
      key: "incomeProjected",
      label: "Projected income",
      color: seriesColor(0),
      values: projected(income),
      dash: PROJECTED,
    },
    {
      ...line,
      key: "expensesProjected",
      label: "Projected expenses",
      color: CHROME.out,
      values: projected(expenses),
      dash: PROJECTED,
    },
  ];
};

export const CrossoverGraph = <M>(h: Html.H<M>, options: CrossoverGraphOptions) => {
  const { book, busy, compact = false, report } = options;
  const { crossoverMonth, points } = report;
  const labels = points.map(({ month }) => intervalLabel(month));
  const series = crossoverSeries(report);
  const named = compact ? series.filter(({ dash }) => dash === undefined) : series;
  const met = points.findIndex(({ month }) => month === crossoverMonth);

  return GraphFrame(
    h,
    options,
    [
      { label: "Investment income", color: seriesColor(0), mark: "line" },
      { label: "Expenses", color: CHROME.out, mark: "line" },
      { label: "Projection", color: CHROME.tick, mark: "dashed" },
    ],
    CartesianChart(h, {
      key: "crossover",
      label: "Crossover",
      busy,
      compact,
      slots: { labels },
      values: MONEY_AXIS,
      series,
      marks:
        met === -1
          ? []
          : [
              {
                at: "slot",
                slot: met,
                color: CHROME.tick,
                ...(!compact && { label: "Crossover" }),
              },
            ],
      tooltip: (index) =>
        TooltipCard(h, {
          title: labels[index] ?? "",
          rows: seriesRows(named, index, inFull(book)),
        }),
    }),
  );
};
