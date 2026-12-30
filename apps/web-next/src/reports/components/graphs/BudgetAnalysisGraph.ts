import type { Book } from "@reeve/contract";
import type { BudgetAnalysisReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { seriesRows, TooltipCard } from "@reeve/ui-next/charts/parts";
import type { Series } from "@reeve/ui-next/charts/series";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";
import { intervalLabel } from "../../labels.ts";
import { GraphFrame, inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

export interface BudgetAnalysisGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: BudgetAnalysisReport;
  readonly graphType?: "Bar" | "Line" | undefined;
  readonly showBalance?: boolean | undefined;
  readonly balanceOnly?: boolean | undefined;
}

const COMPACT_BAR = 8;

const BAR = 18;

export const BudgetAnalysisGraph = <M>(h: Html.H<M>, options: BudgetAnalysisGraphOptions) => {
  const {
    balanceOnly = false,
    book,
    busy,
    compact = false,
    graphType = "Bar",
    report,
    showBalance = true,
  } = options;

  const { intervals } = report;
  const labels = intervals.map(({ date }) => intervalLabel(date));
  const mark = graphType === "Line" ? "line" : "rect";

  const measures = [
    {
      key: "budgeted",
      label: "Budgeted",
      color: seriesColor(0),
      values: intervals.map(({ budgeted }) => budgeted),
    },
    {
      key: "spent",
      label: "Spent",
      color: CHROME.out,
      values: intervals.map(({ spent }) => spent),
    },
    {
      key: "overspendingAdjustment",
      label: "Overspending adjustment",
      color: seriesColor(1),
      values: intervals.map(({ overspendingAdjustment }) => overspendingAdjustment),
    },
  ];

  const shown = balanceOnly ? [] : measures;

  const drawn = shown.map((measure): Series =>
    graphType === "Line"
      ? { kind: "line", ...measure }
      : { kind: "bar", round: "all", most: compact ? COMPACT_BAR : BAR, ...measure },
  );

  const balance: Series = {
    kind: "line",
    key: "balance",
    label: "Balance",
    color: CHROME.ink,
    values: intervals.map((interval) => interval.balance),
  };

  const series = showBalance ? [...drawn, balance] : drawn;

  return GraphFrame(
    h,
    options,
    [
      ...shown.map(({ color, label }) => ({ color, label, mark }) as const),
      ...(showBalance ? [{ label: "Balance", color: CHROME.ink, mark: "line" } as const] : []),
    ],
    CartesianChart(h, {
      key: "budget-analysis",
      label: "Budget analysis",
      busy,
      compact,
      slots: { labels },
      values: MONEY_AXIS,
      series,
      marks: [{ at: "value", value: 0, color: CHROME.axis }],
      tooltip: (index) =>
        TooltipCard(h, {
          title: labels[index] ?? "",
          rows: seriesRows(series, index, inFull(book), mark),
        }),
    }),
  );
};
