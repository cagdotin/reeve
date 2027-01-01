import type { Book } from "@reeve/contract";
import type { CustomReportResult } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui/charts/cartesian";
import { DonutChart } from "@reeve/ui/charts/donut";
import { ChartLegend, seriesRows, TooltipCard } from "@reeve/ui/charts/parts";
import type { Series } from "@reeve/ui/charts/series";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { cn } from "@reeve/ui/cn";
import { donutParts, isMoneyOut, largestRows, timeSeries, totalRows } from "../../custom.ts";
import type { BalanceType, GraphType, GroupBy, ReportMode } from "../../custom.ts";
import { intervalLabel, tenths } from "../../labels.ts";
import { Amount } from "../report-parts.ts";
import { inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

interface CustomGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: CustomReportResult;
  readonly mode: ReportMode;
  readonly graph: GraphType;
  readonly groupBy: GroupBy;
  readonly balanceType: BalanceType;
}

const KEY = "custom";

const LABEL = "Custom report";

const lead = (balanceType: BalanceType) => (isMoneyOut(balanceType) ? CHROME.out : seriesColor(0));

const frame = <M>(h: Html.H<M>, className?: string) => h.div.class(cn("h-full", className));

const Totals = <M>(h: Html.H<M>, options: CustomGraphOptions, kind: "bar" | "area") => {
  const { balanceType, book, busy, compact = false, groupBy, report } = options;
  const rows = totalRows(report, kind === "area" ? "Interval" : groupBy, balanceType);
  const base = {
    key: "value",
    label: balanceType,
    color: lead(balanceType),
    values: rows.map(({ value }) => value),
  };
  const series: readonly Series[] = [
    kind === "bar" ? { ...base, kind: "bar", round: "tip", most: 24 } : { ...base, kind: "area" },
  ];
  return CartesianChart(h, {
    key: KEY,
    label: LABEL,
    class: cn("h-full", options.class),
    busy,
    compact,
    slots: { labels: rows.map(({ name }) => name), every: kind === "bar" },
    values: { ...MONEY_AXIS, spoken: inFull(book) },
    series,
    marks: kind === "bar" ? [{ at: "value", value: 0, color: CHROME.axis }] : [],
    cursor: kind === "bar" ? "band" : "line",
    tooltip: (index) =>
      TooltipCard(h, {
        title: rows[index]?.name ?? "",
        rows: seriesRows(series, index, inFull(book), kind === "bar" ? "rect" : "line"),
      }),
  });
};

const STACK = "grid h-full min-h-0 grid-rows-[auto_1fr] gap-2";

const Donut = <M>(h: Html.H<M>, options: CustomGraphOptions) => {
  const { balanceType, book, busy, compact = false, groupBy, report } = options;
  const parts = donutParts(totalRows(report, groupBy, balanceType));
  const total = parts.reduce((sum, { value }) => sum + value, 0);
  return h.div.class(cn(STACK, options.class)).children(
    compact
      ? h.span
      : ChartLegend(h, {
          items: parts.map(({ name }, slot) => ({ label: name, color: seriesColor(slot) })),
        }),
    DonutChart(h, {
      key: KEY,
      label: LABEL,
      busy,
      parts: parts.map(({ key, value }, slot) => ({ key, value, color: seriesColor(slot) })),
      tooltip: (index) => {
        const part = parts[index];
        return part === undefined
          ? null
          : TooltipCard(h, {
              title: `${part.name} · ${tenths((part.value / total) * 100)}%`,
              rows: [{ key: "value", label: balanceType, text: inFull(book)(part.value) }],
            });
      },
    }),
  );
};

const OverTime = <M>(h: Html.H<M>, options: CustomGraphOptions) => {
  const { balanceType, book, busy, compact = false, graph, report } = options;
  const line = graph === "LineGraph";
  const mark = line ? "line" : "rect";
  const labels = report.intervals.map(({ date }) => intervalLabel(date));
  const series = timeSeries(report, balanceType).map(({ id, name, values }, slot): Series => {
    const base = { key: id, label: name, color: seriesColor(slot), values };
    return line
      ? { ...base, kind: "line" }
      : { ...base, kind: "bar", stack: "groups", most: 32, outlined: true };
  });

  return h.div.class(cn(STACK, options.class)).children(
    compact
      ? h.span
      : ChartLegend(h, { items: series.map(({ color, label }) => ({ color, label, mark })) }),
    CartesianChart(h, {
      key: KEY,
      label: LABEL,
      busy,
      compact,
      slots: { labels },
      values: { ...MONEY_AXIS, spoken: inFull(book) },
      series,
      cursor: line ? "line" : "band",
      tooltip: (index) =>
        TooltipCard(h, {
          title: labels[index] ?? "",
          rows: seriesRows(series, index, inFull(book), mark),
        }),
    }),
  );
};

const Largest = <M>(h: Html.H<M>, options: CustomGraphOptions) => {
  const { balanceType, book, groupBy, report } = options;
  return h.div.class(cn("grid content-start gap-1 text-xs", options.class)).children(
    largestRows(totalRows(report, groupBy, balanceType)).map(({ key, name, value }) =>
      h.div
        .key(key)
        .class("flex justify-between gap-2")
        .children(
          h.span.class("truncate text-muted-foreground").children(name),
          Amount(h, book, value, { tone: "none" }),
        ),
    ),
  );
};

export const CustomGraph = <M>(h: Html.H<M>, options: CustomGraphOptions) => {
  const { graph, mode } = options;
  if (graph === "TableGraph") {
    return frame(h).children(Largest(h, options));
  }
  if (mode === "time") {
    return frame(h).children(OverTime(h, options));
  }
  if (graph === "DonutGraph") {
    return frame(h).children(Donut(h, options));
  }
  return frame(h).children(Totals(h, options, graph === "AreaGraph" ? "area" : "bar"));
};
