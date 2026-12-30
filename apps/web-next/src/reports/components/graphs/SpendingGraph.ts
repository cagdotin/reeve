import type { Book } from "@reeve/contract";
import type { SpendingReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { seriesRows, TooltipCard } from "@reeve/ui-next/charts/parts";
import type { LineSeries } from "@reeve/ui-next/charts/series";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import { shortMonth } from "../../labels.ts";
import { comparisonLabel, spendingDays } from "../../spending.ts";
import type { SpendingMode } from "../../spending.ts";
import { GraphFrame, inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

export interface SpendingGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: SpendingReport;
  readonly mode: SpendingMode;
}

export const SpendingGraph = <M>(h: Html.H<M>, options: SpendingGraphOptions) => {
  const { book, busy, compact = false, mode, report } = options;
  const days = spendingDays(report, mode);

  const compared: LineSeries = {
    kind: "line",
    key: "compare",
    label: shortMonth(report.compare),
    color: seriesColor(0),
    values: days.map(({ compare }) => compare),
    width: 1.5,
  };

  const other: LineSeries = {
    kind: "line",
    key: "other",
    label: comparisonLabel(mode, report),
    color: seriesColor(1),
    values: days.map((day) => day.other),
    width: 1.5,
    dotted: true,
  };

  const series = [other, compared];

  return GraphFrame(
    h,
    options,
    [compared, other].map(({ color, label }) => ({ color, label, mark: "line" })),
    CartesianChart(h, {
      key: "spending",
      label: "Spending",
      busy,
      compact,
      slots: { labels: days.map(({ day }) => day) },
      values: MONEY_AXIS,
      series,
      tooltip: (index) =>
        TooltipCard(h, {
          title: `Day ${Number(days[index]?.day ?? 0)}`,
          rows: seriesRows(series, index, inFull(book)),
        }),
    }),
  );
};
