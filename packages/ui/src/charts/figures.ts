import type { PlotOptions } from "./geometry/plot.ts";
import type { Series } from "./series.ts";

const MOST = 24;

const picked = (count: number): readonly number[] =>
  count <= MOST
    ? Array.from({ length: count }, (_, index) => index)
    : Array.from({ length: MOST }, (_, index) => Math.round((index * (count - 1)) / (MOST - 1)));

const valueAt = (series: Series, index: number, say: (value: number) => string) => {
  const values = series.kind === "range" ? [series.low, series.high] : [series.values];
  const said = values.map((all) => all[index] ?? null).filter((value) => value !== null);
  return said.length === 0 ? null : said.map(say).join(" to ");
};

export const figuresOf = ({ series, slots: { labels }, values }: PlotOptions): string =>
  JSON.stringify({
    slots: labels.length,
    series: series.map((each) => ({
      label: each.label,
      points: picked(labels.length).flatMap((index) => {
        const said = valueAt(each, index, values.spoken ?? values.format);
        return said === null ? [] : [`${labels[index]} ${said}`];
      }),
    })),
  });
