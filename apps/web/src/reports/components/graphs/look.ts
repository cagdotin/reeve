import type { Book } from "@reeve/contract";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui/charts/cartesian";
import { ChartLegend, seriesRows, TooltipCard } from "@reeve/ui/charts/parts";
import type { LegendItem } from "@reeve/ui/charts/parts";
import { money } from "#books/format";
import { compactMoney } from "../../labels.ts";

export interface GraphLook {
  readonly compact?: boolean;
  readonly busy?: boolean;
  readonly class?: string;
}

export const MONEY_AXIS = { format: compactMoney };

export const inFull = (book: Book) => (amount: number) => money(book, amount);

export const GraphFrame = <M, R>(
  h: Html.H<M>,
  { class: className, compact = false }: GraphLook,
  legend: readonly LegendItem[],
  chart: View.Content<M, R>,
) =>
  h.div
    .class(className ?? "grid h-80 grid-rows-[auto_1fr] gap-2")
    .children(compact || legend.length === 0 ? h.span : ChartLegend(h, { items: legend }), chart);

type ChartOptions = Parameters<typeof CartesianChart>[1];

interface MoneyGraphOptions extends GraphLook, Pick<ChartOptions, "label" | "marks" | "series"> {
  readonly book: Book;
  readonly slots: readonly string[];
  readonly legend: readonly LegendItem[];
  readonly told?: ChartOptions["series"];
  readonly titled?: (index: number) => string;
  readonly mark?: Parameters<typeof seriesRows>[3];
}

export const MoneyGraph = <M>(h: Html.H<M>, options: MoneyGraphOptions) => {
  const { book, busy, compact = false, label, legend, mark, marks, series, slots } = options;
  const { titled, told = series } = options;
  return GraphFrame(
    h,
    options,
    legend,
    CartesianChart(h, {
      key: "money",
      label,
      busy,
      compact,
      slots: { labels: slots },
      values: { ...MONEY_AXIS, spoken: inFull(book) },
      series,
      ...(marks !== undefined && { marks }),
      tooltip: (index) =>
        TooltipCard(h, {
          title: titled?.(index) ?? slots[index] ?? "",
          rows: seriesRows(told, index, inFull(book), mark),
        }),
    }),
  );
};
