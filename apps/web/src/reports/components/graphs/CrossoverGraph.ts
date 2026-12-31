import type { Book } from "@reeve/contract";
import type { CrossoverReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import type { LineSeries } from "@reeve/ui/charts/series";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { intervalLabel } from "../../labels.ts";
import { MoneyGraph } from "./look.ts";
import type { GraphLook } from "./look.ts";

interface CrossoverGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: CrossoverReport;
}

const PROJECTED = "5 4";

const crossoverSeries = ({ points }: CrossoverReport): readonly LineSeries[] => {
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
  const { compact = false, report } = options;
  const { crossoverMonth, points } = report;
  const labels = points.map(({ month }) => intervalLabel(month));
  const series = crossoverSeries(report);
  const named = compact ? series.filter(({ dash }) => dash === undefined) : series;
  const met = points.findIndex(({ month }) => month === crossoverMonth);
  return MoneyGraph(h, {
    ...options,
    label: "Crossover",
    slots: labels,
    legend: [
      { label: "Investment income", color: seriesColor(0), mark: "line" },
      { label: "Expenses", color: CHROME.out, mark: "line" },
      { label: "Projection", color: CHROME.tick, mark: "dashed" },
    ],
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
    told: named,
  });
};
