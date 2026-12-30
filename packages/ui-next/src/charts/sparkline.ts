import type { Html } from "effect/ui/html";
import { cn } from "../cn.ts";
import { px } from "./geometry/number.ts";
import { sparkPoints, trendHeights } from "./geometry/spark.ts";
import { CHART_COLORS, CHROME } from "./theme.ts";

const WIDTH = 56;

const HEIGHT = 18;

export const Sparkline = <M>(h: Html.H<M>, values: readonly number[]) => {
  const points = sparkPoints(values, WIDTH, HEIGHT);
  const last = points.at(-1);

  return last === undefined
    ? null
    : h.svg
        .class("shrink-0")
        .attrs({
          "aria-hidden": "true",
          viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
          width: String(WIDTH),
          height: String(HEIGHT),
        })
        .children(
          points.length > 1
            ? h.polyline.attrs({
                points: points.map(({ x, y }) => `${px(x)},${px(y)}`).join(" "),
                fill: "none",
                stroke: CHROME.tick,
                "stroke-width": "1.25",
                "stroke-linejoin": "round",
                "stroke-linecap": "round",
              })
            : null,
          h.circle.attrs({ cx: px(last.x), cy: px(last.y), r: "1.75", fill: CHROME.tick }),
        );
};

export interface TrendLineOptions {
  readonly values: readonly number[];
  readonly expected: number;
  readonly color: string;
  readonly title: string;
}

export const TrendLine = <M>(
  h: Html.H<M>,
  { values, expected, color, title }: TrendLineOptions,
) => {
  const { heights, level } = trendHeights(values, expected);
  const last = heights.at(-1);

  if (last === undefined || heights.length < 2) {
    return null;
  }

  const across = (index: number) => (index / (heights.length - 1)) * 100;

  return h.span
    .class(cn(CHART_COLORS, "relative block h-5 w-full"))
    .attr("title", title)
    .children(
      h.svg
        .class("absolute inset-0 size-full overflow-visible")
        .attrs({ "aria-hidden": "true", viewBox: "0 0 100 100", preserveAspectRatio: "none" })
        .children(
          h.line.attrs({
            x1: "0",
            x2: "100",
            y1: px(level),
            y2: px(level),
            stroke: CHROME.axis,
            "stroke-width": "1",
            "vector-effect": "non-scaling-stroke",
          }),
          h.polyline.attrs({
            points: heights.map((y, index) => `${px(across(index))},${px(y)}`).join(" "),
            fill: "none",
            stroke: color,
            "stroke-width": "1.5",
            "stroke-linejoin": "round",
            "vector-effect": "non-scaling-stroke",
          }),
        ),
      h.span
        .class("absolute right-0 size-1 translate-x-1/2 -translate-y-1/2 rounded-full")
        .style({ top: `${px(last)}%`, backgroundColor: color }),
    );
};
