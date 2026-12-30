import type { Book } from "@reeve/contract";
import type { NetWorthReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { foldSeries } from "@reeve/ui-next/charts/fold";
import { seriesRows, TooltipCard } from "@reeve/ui-next/charts/parts";
import type { AreaSeries } from "@reeve/ui-next/charts/series";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import { intervalLabel } from "../../labels.ts";
import { GraphFrame, inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

export interface NetWorthGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: NetWorthReport;
  readonly mode?: "trend" | "stacked" | undefined;
}

const trend = ({ points }: NetWorthReport): readonly AreaSeries[] => [
  {
    kind: "area",
    key: "netWorth",
    label: "Net worth",
    color: seriesColor(0),
    values: points.map(({ netWorth }) => netWorth),
  },
];

const stacked = ({ accounts, points }: NetWorthReport): readonly AreaSeries[] =>
  foldSeries(
    accounts.map(({ id, name }) => ({
      id,
      name,
      size: Math.abs(points.at(-1)?.balances[id] ?? 0),
    })),
  ).map(({ id, members, name }, slot) => ({
    kind: "area",
    key: id,
    label: name,
    color: seriesColor(slot),
    values: points.map(({ balances }) =>
      members.reduce((sum, member) => sum + (balances[member] ?? 0), 0),
    ),
    stack: "balances",
    fill: 0.25,
    width: 1.5,
  }));

export const NetWorthGraph = <M>(h: Html.H<M>, options: NetWorthGraphOptions) => {
  const { book, busy, compact = false, mode = "trend", report } = options;
  const series = mode === "stacked" ? stacked(report) : trend(report);
  const labels = report.points.map(({ date }) => intervalLabel(date));

  return GraphFrame(
    h,
    options,
    mode === "stacked" ? series.map(({ color, label }) => ({ color, label })) : [],
    CartesianChart(h, {
      key: "net-worth",
      label: "Net worth",
      busy,
      compact,
      slots: { labels },
      values: MONEY_AXIS,
      series,
      tooltip: (index) =>
        TooltipCard(h, {
          title: labels[index] ?? "",
          rows: seriesRows(series, index, inFull(book)),
        }),
    }),
  );
};
