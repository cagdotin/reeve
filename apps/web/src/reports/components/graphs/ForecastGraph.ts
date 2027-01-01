import type { Book } from "@reeve/contract";
import type { BalanceForecastReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui/charts/cartesian";
import { LineKey, seriesRows, TooltipCard } from "@reeve/ui/charts/parts";
import type { LineSeries, Mark } from "@reeve/ui/charts/series";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { cn } from "@reeve/ui/cn";
import {
  balancesOf,
  datesOf,
  isComparison,
  lineLook,
  longDate,
  tickLabel,
  todaySlot,
} from "../../forecast.ts";
import type { BalanceForecastMeta } from "../../settings.ts";
import { Amount } from "../report-parts.ts";
import { inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

interface ForecastGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: BalanceForecastReport;
  readonly yAxisBase?: BalanceForecastMeta["yAxisBase"] | undefined;
}

const seriesOf = (report: BalanceForecastReport): readonly LineSeries[] => {
  const { chartData, lines } = report;
  if (isComparison(report)) {
    return lines.map(({ dataKey, id, name }, index) => ({
      kind: "line",
      key: id,
      label: name,
      values: balancesOf(chartData, dataKey),
      ...lineLook(index),
    }));
  }

  return [
    {
      kind: "line",
      key: "balance",
      label: "Balance",
      color: seriesColor(0),
      belowZero: seriesColor(7),
      values: balancesOf(chartData, "balance"),
    },
  ];
};

const marksOf = (report: BalanceForecastReport, compact: boolean): readonly Mark[] => {
  const slot = todaySlot(report);
  return [
    ...(slot === -1
      ? []
      : [
          {
            at: "slot",
            slot,
            color: CHROME.tick,
            dash: "4 4",
            ...(!compact && { label: "Today", above: true }),
          } as const,
        ]),
    ...(report.hasNegativeBalance ? [{ at: "value", value: 0, color: CHROME.axis } as const] : []),
  ];
};

export const ForecastGraph = <M>(h: Html.H<M>, options: ForecastGraphOptions) => {
  const { book, busy, class: className, compact = false, report, yAxisBase = "Auto" } = options;
  const dates = datesOf(report.chartData);
  const series = seriesOf(report);
  return CartesianChart(h, {
    key: "forecast",
    label: "Balance forecast",
    class: className ?? "h-80",
    busy,
    compact,
    slots: { labels: dates.map(tickLabel) },
    values: {
      ...MONEY_AXIS,
      spoken: inFull(book),
      from: yAxisBase === "Zero-Based" ? "zero" : "data",
    },
    margin: { top: compact ? 8 : 22, right: 8 },
    series,
    marks: marksOf(report, compact),
    tooltip: (index) =>
      TooltipCard(h, {
        title: longDate(dates[index] ?? ""),
        rows: seriesRows(series, index, inFull(book)),
      }),
  });
};

export const SeriesKey = <M>(h: Html.H<M>, index: number, name: string) =>
  h.span
    .class("flex min-w-0 items-center gap-2")
    .children(LineKey(h, lineLook(index)), h.span.class("truncate").children(name));

interface SeriesSummaryOptions {
  readonly book: Book;
  readonly lines: BalanceForecastReport["lines"];
  readonly compact?: boolean;
}

export const SeriesSummary = <M>(
  h: Html.H<M>,
  { book, compact = false, lines }: SeriesSummaryOptions,
) =>
  h.table.class(cn("w-full text-xs", compact ? "mb-1" : "mb-2")).children(
    h.thead
      .class("text-muted-foreground")
      .children(
        h.tr.children(
          h.th.class("pb-1 text-left font-normal").children("Line"),
          h.th.class("pb-1 text-right font-normal").children("Ending balance"),
          compact
            ? null
            : h.th.class("pb-1 text-right font-normal").children("Lowest visible point"),
        ),
      ),
    h.tbody.children(
      lines.map(({ endingPoint, id, lowestPoint, name }, index) =>
        h.tr.key(id).children(
          h.th
            .class(cn("pr-3 text-left font-normal", compact ? "py-0.5" : "py-1"))
            .attr("scope", "row")
            .children(SeriesKey(h, index, name)),
          h.td
            .class("text-right whitespace-nowrap")
            .children(endingPoint === null ? "No data" : Amount(h, book, endingPoint.balance)),
          compact
            ? null
            : h.td
                .class("pl-4 text-right whitespace-nowrap")
                .children(
                  ...(lowestPoint === null
                    ? ["No data"]
                    : [
                        Amount(h, book, lowestPoint.balance),
                        " ",
                        h.span
                          .class("text-muted-foreground")
                          .children(`(${longDate(lowestPoint.date)})`),
                      ]),
                ),
        ),
      ),
    ),
  );
