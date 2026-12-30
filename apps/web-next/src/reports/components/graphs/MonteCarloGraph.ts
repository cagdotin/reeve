import type { Book } from "@reeve/contract";
import type { MonteCarloReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { TooltipCard } from "@reeve/ui-next/charts/parts";
import type { Series } from "@reeve/ui-next/charts/series";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import type { Scenario } from "../../monte-carlo/runs.ts";
import { inFull, MONEY_AXIS } from "./look.ts";
import type { GraphLook } from "./look.ts";

type Band = MonteCarloReport["percentileBands"][number];

export interface MonteCarloGraphOptions extends GraphLook {
  readonly book: Book;
  readonly bands: readonly Band[];
  readonly startAge: number;
  readonly scenario?: Scenario;
  readonly worstRunPath?: readonly number[];
}

const LEVELS = [
  { key: "p90", label: "Best 10%" },
  { key: "p75", label: "Top quartile" },
  { key: "p50", label: "Median" },
  { key: "p25", label: "Bottom quartile" },
  { key: "p10", label: "Worst 10%" },
] as const;

const SINGLE = {
  "single-worst": { level: null, label: "Single worst run" },
  "worst-case": { level: "p5", label: "Worst-case (5th percentile)" },
  pessimistic: { level: "p30", label: "Pessimistic (30th percentile)" },
  median: { level: "p50", label: "Median (50th percentile)" },
  optimistic: { level: "p70", label: "Optimistic (70th percentile)" },
} as const;

const ageTitle = (year: number, age: number) => (year === 0 ? `Start (age ${age})` : `Age ${age}`);

export const MonteCarloGraph = <M>(h: Html.H<M>, options: MonteCarloGraphOptions) => {
  const {
    bands,
    book,
    busy,
    class: className,
    compact = false,
    scenario = "all",
    startAge,
  } = options;

  const color = seriesColor(0);
  const at = (level: Exclude<keyof Band, "year">) => bands.map((band) => band[level]);

  const single = () => {
    if (scenario === "all") {
      return null;
    }

    const { label, level } = SINGLE[scenario];

    return {
      label,
      values:
        level === null
          ? bands.map(({ year }) => options.worstRunPath?.[year] ?? null)
          : bands.map((band) => band[level]),
    };
  };

  const chosen = single();

  const fan: readonly Series[] = [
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
  ];

  const rowsAt = (band: Band, index: number) =>
    chosen === null
      ? LEVELS.map(({ key, label }) => ({ key, label, amount: band[key] }))
      : [{ key: scenario, label: chosen.label, amount: chosen.values[index] ?? 0 }];

  return CartesianChart(h, {
    key: "monte-carlo",
    label: "Monte Carlo",
    class: className ?? "h-96",
    busy,
    compact,
    slots: { labels: bands.map(({ year }) => String(startAge + year)) },
    values: MONEY_AXIS,
    margin: { top: 8, right: 8 },
    series: chosen === null ? fan : [{ kind: "area", key: scenario, color, fill: 0.08, ...chosen }],
    tooltip: (index) => {
      const band = bands[index];

      return band === undefined
        ? null
        : TooltipCard(h, {
            title: ageTitle(band.year, startAge + band.year),
            rows: rowsAt(band, index).map(({ amount, key, label }) => ({
              key,
              label,
              text: inFull(book)(amount),
              color,
            })),
          });
    },
  });
};
