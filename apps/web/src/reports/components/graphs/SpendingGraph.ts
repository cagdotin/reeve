import type { Book } from "@reeve/contract";
import type { SpendingReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import type { LineSeries } from "@reeve/ui/charts/series";
import { seriesColor } from "@reeve/ui/charts/theme";
import { shortMonth } from "../../labels.ts";
import { comparisonLabel, spendingDays } from "../../spending.ts";
import type { SpendingMode } from "../../spending.ts";
import { MoneyGraph } from "./look.ts";
import type { GraphLook } from "./look.ts";

interface SpendingGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: SpendingReport;
  readonly mode: SpendingMode;
}

export const SpendingGraph = <M>(h: Html.H<M>, options: SpendingGraphOptions) => {
  const { mode, report } = options;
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
  return MoneyGraph(h, {
    ...options,
    label: "Spending",
    slots: days.map(({ day }) => day),
    legend: [compared, other].map(({ color, label }) => ({ color, label, mark: "line" })),
    series,
    titled: (index) => `Day ${Number(days[index]?.day ?? 0)}`,
  });
};
