import type { Book } from "@reeve/contract";
import type { MonteCarloReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { TooltipCard } from "@reeve/ui-next/charts/parts";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import { inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

type Band = MonteCarloReport["percentileBands"][number];

export interface MonteCarloGraphOptions extends GraphLook {
  readonly book: Book;
  readonly bands: readonly Band[];
  readonly startAge: number;
}

const LEVELS = [
  { key: "p90", label: "Best 10%" },
  { key: "p75", label: "Top quartile" },
  { key: "p50", label: "Median" },
  { key: "p25", label: "Bottom quartile" },
  { key: "p10", label: "Worst 10%" },
] as const;

const ageTitle = (year: number, age: number) => (year === 0 ? `Start (age ${age})` : `Age ${age}`);

export const MonteCarloGraph = <M>(h: Html.H<M>, options: MonteCarloGraphOptions) => {
  const { bands, book, busy, class: className, compact = false, startAge } = options;
  const color = seriesColor(0);
  const at = (level: Exclude<keyof Band, "year">) => bands.map((band) => band[level]);

  return CartesianChart(h, {
    key: "monte-carlo",
    label: "Monte Carlo",
    class: className ?? "h-96",
    busy,
    compact,
    slots: { labels: bands.map(({ year }) => String(startAge + year)) },
    values: MONEY_AXIS,
    margin: { top: 8, right: 8 },
    series: [
      {
        kind: "range",
        key: "band80",
        label: "10th to 90th percentile",
        color,
        low: at("p10"),
        high: at("p90"),
        fill: 0.15,
      },
      {
        kind: "range",
        key: "band50",
        label: "25th to 75th percentile",
        color,
        low: at("p25"),
        high: at("p75"),
        fill: 0.3,
      },
      { kind: "line", key: "p50", label: "Median", color, values: at("p50") },
    ],
    tooltip: (index) => {
      const band = bands[index];

      return band === undefined
        ? null
        : TooltipCard(h, {
            title: ageTitle(band.year, startAge + band.year),
            rows: LEVELS.map(({ key, label }) => ({
              key,
              label,
              text: inFull(book)(band[key]),
              color,
            })),
          });
    },
  });
};
