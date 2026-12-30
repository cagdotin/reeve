import type { Book } from "@reeve/contract";
import type { CashFlowReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { seriesRows, TooltipCard } from "@reeve/ui-next/charts/parts";
import type { Series } from "@reeve/ui-next/charts/series";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";
import { intervalLabel } from "../../labels.ts";
import { GraphFrame, inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

export interface CashFlowGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: CashFlowReport;
  readonly showBalance?: boolean;
}

const COMPACT_BAR = 10;

const BAR = 20;

const MANY = 40;

const barWidth = (count: number, compact: boolean) => {
  if (compact) {
    return COMPACT_BAR;
  }

  return count > MANY ? undefined : BAR;
};

export const CashFlowGraph = <M>(h: Html.H<M>, options: CashFlowGraphOptions) => {
  const { book, busy, compact = false, report, showBalance = true } = options;
  const { points } = report;
  const labels = points.map(({ date }) => intervalLabel(date));

  const bar = {
    kind: "bar",
    stack: "flow",
    round: "tip",
    size: barWidth(points.length, compact),
  } as const;

  const series: readonly Series[] = [
    {
      ...bar,
      key: "income",
      label: "Income",
      color: seriesColor(0),
      values: points.map(({ income }) => income),
    },
    {
      ...bar,
      key: "expenses",
      label: "Expenses",
      color: CHROME.out,
      values: points.map(({ expenses }) => expenses),
    },
    ...(showBalance
      ? [
          {
            kind: "line",
            key: "balance",
            label: "Balance",
            color: CHROME.ink,
            values: points.map(({ balance }) => balance),
          } as const,
        ]
      : []),
  ];

  return GraphFrame(
    h,
    options,
    series.map(({ color, kind, label }) => ({
      color,
      label,
      mark: kind === "line" ? "line" : "rect",
    })),
    CartesianChart(h, {
      key: "cash-flow",
      label: "Cash flow",
      busy,
      compact,
      slots: { labels },
      values: MONEY_AXIS,
      series,
      marks: [{ at: "value", value: 0, color: CHROME.axis }],
      tooltip: (index) =>
        TooltipCard(h, {
          title: labels[index] ?? "",
          rows: seriesRows(series, index, inFull(book)),
        }),
    }),
  );
};
