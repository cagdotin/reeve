import type { Html } from "effect/ui/html";
import { boxPath } from "./geometry/bars.ts";
import type { Corners } from "./geometry/bars.ts";
import { inside, nearest } from "./geometry/hit.ts";
import { px } from "./geometry/number.ts";
import { areaPath, drawnIndices, linePath, runs } from "./geometry/path.ts";
import type { Point } from "./geometry/path.ts";
import { areaEdges, barBoxes, linePoints, plotOf } from "./geometry/plot.ts";
import type { AxisLabel, DrawnBar, Plot, PlotOptions } from "./geometry/plot.ts";
import { LABEL_SIZE } from "./geometry/text.ts";
import { figuresOf } from "./figures.ts";
import type { Tip } from "./parts.ts";
import type { AreaSeries, BarSeries, LineSeries, Mark, RangeSeries, Series } from "./series.ts";
import { ChartFrame, remembered } from "./state.ts";
import type { ChartFrameOptions, ChartView } from "./state.ts";
import { CHROME } from "./theme.ts";

export interface CartesianOptions<M, R> extends ChartFrameOptions, PlotOptions {
  readonly cursor?: "line" | "band";
  readonly tooltip: Tip<M, R>;
}

const WIDTH = 2;

const DOTTED = "1 4";

const straight = (from: Point, to: Point) => ({
  x1: px(from.x),
  y1: px(from.y),
  x2: px(to.x),
  y2: px(to.y),
});

const AxisText = <M>(
  h: Html.H<M>,
  { key, text }: AxisLabel,
  place: Point & { readonly anchor: "end" | "middle" },
) =>
  h.svgText
    .key(key)
    .attrs({
      x: px(place.x),
      y: px(place.y),
      "text-anchor": place.anchor,
      "font-size": String(LABEL_SIZE),
      fill: CHROME.tick,
    })
    .children(text);

const Grid = <M>(h: Html.H<M>, { box, ticks, y }: Plot) =>
  h.g
    .key("grid")
    .attrs({ stroke: CHROME.grid })
    .children(
      ticks.map((tick) =>
        h.line
          .key(String(tick))
          .attrs(straight({ x: box.x, y: y(tick) }, { x: box.x + box.width, y: y(tick) })),
      ),
    );

const Axes = <M>(h: Html.H<M>, { box, bottom, slotLabels, valueLabels }: Plot) =>
  h.g.key("axes").children(
    h.line.key("line").attrs({
      ...straight({ x: box.x, y: bottom }, { x: box.x + box.width, y: bottom }),
      stroke: CHROME.axis,
    }),
    h.g.key("slots").children(
      slotLabels.map((label) =>
        AxisText(h, label, {
          x: label.at,
          y: bottom + 8 + LABEL_SIZE * 0.71,
          anchor: "middle",
        }),
      ),
    ),
    h.g.key("values").children(
      valueLabels.map((label) =>
        AxisText(h, label, {
          x: box.x - 8,
          y: label.at + LABEL_SIZE * 0.355,
          anchor: "end",
        }),
      ),
    ),
  );

const Lone = <M>(h: Html.H<M>, key: string, points: readonly (Point | null)[], color: string) =>
  runs(points).flatMap((run) => {
    const [point] = run;
    return run.length === 1 && point !== undefined
      ? [
          h.circle
            .key(`${key}-${px(point.x)}`)
            .attrs({ cx: px(point.x), cy: px(point.y), r: "3", fill: color }),
        ]
      : [];
  });

const Line = <M>(h: Html.H<M>, plot: Plot, series: LineSeries, id: string) => {
  const { box, bottom, y } = plot;
  const all = linePoints(plot, series.values, series.bridged);
  const points = drawnIndices(all, box.width).map((index) => all[index] ?? null);
  const zero = String(Math.max(0, Math.min((y(0) - box.y) / (box.height || 1), 1)));
  return h.g.key(series.key).children(
    series.belowZero === undefined
      ? null
      : h.linearGradient
          .key("sign")
          .attrs({
            id,
            gradientUnits: "userSpaceOnUse",
            x1: "0",
            x2: "0",
            y1: px(box.y),
            y2: px(bottom),
          })
          .children(
            h.stop.key("above").attrs({ offset: zero, "stop-color": series.color }),
            h.stop.key("below").attrs({ offset: zero, "stop-color": series.belowZero }),
          ),
    h.path.key("line").attrs({
      d: linePath(points, series.curve ?? "monotone"),
      fill: "none",
      stroke: series.belowZero === undefined ? series.color : `url(#${id})`,
      "stroke-width": String(series.width ?? WIDTH),
      "stroke-dasharray": series.dotted === true ? DOTTED : series.dash,
      "stroke-linecap": series.dotted === true ? "round" : undefined,
      "stroke-opacity": series.opacity === undefined ? undefined : String(series.opacity),
    }),
    series.dots === undefined
      ? Lone(h, "lone", points, series.color)
      : points.flatMap((point) =>
          point === null
            ? []
            : [
                h.circle.key(px(point.x)).attrs({
                  cx: px(point.x),
                  cy: px(point.y),
                  r: String(series.dots),
                  fill: series.color,
                  "fill-opacity": series.opacity === undefined ? undefined : String(series.opacity),
                }),
              ],
        ),
  );
};

const Area = <M>(h: Html.H<M>, plot: Plot, series: AreaSeries, id: string) => {
  const all = areaEdges(plot, series.key, series.values);
  const tops = all.map((edge) => edge && { x: edge.x, y: edge.top });
  const kept = drawnIndices(tops, plot.box.width);
  const line = kept.map((index) => tops[index] ?? null);
  const { fill = 0.04, color } = series;
  return h.g.key(series.key).children(
    fill === "fade"
      ? h.linearGradient
          .key("fade")
          .attrs({ id, x1: "0", y1: "0", x2: "0", y2: "1" })
          .children(
            h.stop.key("top").attrs({ offset: "0", "stop-color": color, "stop-opacity": "0.1" }),
            h.stop.key("bottom").attrs({ offset: "1", "stop-color": color, "stop-opacity": "0" }),
          )
      : null,
    h.path.key("fill").attrs({
      d: areaPath(
        kept.map((index) => all[index] ?? null),
        "monotone",
      ),
      fill: fill === "fade" ? `url(#${id})` : color,
      "fill-opacity": fill === "fade" ? undefined : String(fill),
    }),
    h.path.key("line").attrs({
      d: linePath(line, "monotone"),
      fill: "none",
      stroke: color,
      "stroke-width": String(series.width ?? WIDTH),
    }),
    Lone(h, "lone", line, color),
  );
};

const Range = <M>(h: Html.H<M>, plot: Plot, { key, low, high, color, fill }: RangeSeries) => {
  const lows = linePoints(plot, low);
  const edges = linePoints(plot, high).map((point, index) => {
    const under = lows[index];
    return point && under ? { x: point.x, top: point.y, bottom: under.y } : null;
  });
  return h.path
    .key(key)
    .attrs({ d: areaPath(edges, "monotone"), fill: color, "fill-opacity": String(fill) });
};

const TIP_RADIUS = 4;

const ALL_RADIUS = 2;

const cornersOf = ({ round }: BarSeries, up: boolean): Corners => {
  if (round === undefined) {
    return [0, 0, 0, 0];
  }
  if (round === "all") {
    return [ALL_RADIUS, ALL_RADIUS, ALL_RADIUS, ALL_RADIUS];
  }
  return up ? [TIP_RADIUS, TIP_RADIUS, 0, 0] : [0, 0, TIP_RADIUS, TIP_RADIUS];
};

const FADED = "0.45";

const Bars = <M>(h: Html.H<M>, plot: Plot, series: BarSeries) => {
  const outline = series.outlined === true ? { stroke: CHROME.surface } : {};
  const pathOf = (bars: readonly DrawnBar[]) =>
    bars.map(({ box, up }) => boxPath(box, cornersOf(series, up))).join("");
  const { faded, solid } = Object.groupBy(barBoxes(plot, series.key), ({ index }) =>
    series.faded?.(index) === true ? "faded" : "solid",
  );
  return h.g
    .key(series.key)
    .attrs({ fill: series.color, ...outline })
    .children(
      solid === undefined ? null : h.path.key("solid").attr("d", pathOf(solid)),
      faded === undefined
        ? null
        : h.path.key("faded").attrs({ d: pathOf(faded), "fill-opacity": FADED }),
    );
};

const markLine = ({ box, bottom, slots, y }: Plot, mark: Mark) => {
  if (mark.at === "value") {
    return { from: { x: box.x, y: y(mark.value) }, to: { x: box.x + box.width, y: y(mark.value) } };
  }
  const x = slots.centers[mark.slot] ?? box.x;
  return { from: { x, y: bottom }, to: { x, y: box.y } };
};

const isDrawn = ({ domain, slots }: Plot, mark: Mark) =>
  mark.at === "value"
    ? mark.value >= domain[0] && mark.value <= domain[1]
    : slots.centers[mark.slot] !== undefined;

const markText = ({ box }: Plot, mark: Mark, { from, to }: ReturnType<typeof markLine>) => {
  if (mark.at === "slot" && mark.above === true) {
    return { x: to.x, y: box.y - 6, anchor: "middle" } as const;
  }
  return {
    x: Math.max(from.x, to.x) - 5,
    y: Math.min(from.y, to.y) + 5 + LABEL_SIZE * 0.71,
    anchor: "end",
  } as const;
};

const MarkLine = <M>(h: Html.H<M>, plot: Plot, mark: Mark) => {
  const line = markLine(plot, mark);
  const key = mark.at === "value" ? `value-${mark.value}` : `slot-${mark.slot}`;
  return h.g.key(key).children(
    h.line.key("line").attrs({
      ...straight(line.from, line.to),
      stroke: mark.color,
      "stroke-dasharray": mark.dash,
      "stroke-opacity": mark.opacity === undefined ? undefined : String(mark.opacity),
    }),
    mark.label === undefined
      ? null
      : AxisText(h, { key: "label", text: mark.label, at: 0, size: 0 }, markText(plot, mark, line)),
  );
};

interface Scene extends PlotOptions {
  readonly plot: Plot;
  readonly id: string;
}

const Under = <M>(h: Html.H<M>, { plot, series, id, compact }: Scene) =>
  h.g.key("under").children(
    compact === true ? null : Grid(h, plot),
    series.map((each) => {
      if (each.kind === "area") {
        return Area(h, plot, each, `${id}-${each.key}`);
      }
      return each.kind === "range" ? Range(h, plot, each) : null;
    }),
  );

const Over = <M>(h: Html.H<M>, { plot, series, marks = [], id, compact }: Scene) =>
  h.g.key("over").children(
    series.map((each) => (each.kind === "bar" ? Bars(h, plot, each) : null)),
    marks.filter((mark) => isDrawn(plot, mark)).map((mark) => MarkLine(h, plot, mark)),
    series.map((each) => (each.kind === "line" ? Line(h, plot, each, `${id}-${each.key}`) : null)),
    compact === true ? null : Axes(h, plot),
  );

const Cursor = <M>(
  h: Html.H<M>,
  { box, bottom, slots }: Plot,
  x: number,
  cursor: "line" | "band",
) =>
  cursor === "line"
    ? h.line.key("cursor").attrs({
        ...straight({ x, y: box.y }, { x, y: bottom }),
        stroke: CHROME.axis,
      })
    : h.rect.key("cursor").attrs({
        x: px(x - slots.band / 2),
        y: px(box.y),
        width: px(slots.band),
        height: px(box.height),
        fill: CHROME.grid,
        "fill-opacity": "0.6",
      });

const topOf = (plot: Plot, series: Series, index: number) => {
  if (series.kind === "range" || series.kind === "bar") {
    return null;
  }
  const value = series.values[index] ?? null;
  return value === null || series.kind === "line"
    ? value
    : (plot.spans.get(series.key)?.[index]?.[1] ?? null);
};

const Dots = <M>(h: Html.H<M>, plot: Plot, series: readonly Series[], index: number) =>
  series.flatMap((each) => {
    const value = topOf(plot, each, index);
    if (value === null) {
      return [];
    }
    const below = each.kind === "line" && value < 0 ? each.belowZero : undefined;
    return [
      h.circle.key(`dot-${each.key}`).attrs({
        cx: px(plot.slots.centers[index] ?? 0),
        cy: px(plot.y(value)),
        r: "4",
        fill: below ?? each.color,
        stroke: CHROME.surface,
        "stroke-width": "2",
      }),
    ];
  });

const pointedAt = (plot: Plot, { pointer, index }: ChartView) => {
  if (pointer === null) {
    return index === null ? null : { index, y: plot.box.y + plot.box.height / 2 };
  }
  const found = inside(plot.box, pointer) ? nearest(plot.slots.centers, pointer.x) : null;
  return found === null ? null : { index: found, y: pointer.y };
};

export const CartesianChart = <M, R>(h: Html.H<M>, options: CartesianOptions<M, R>) => {
  const { series, tooltip, cursor = "line" } = options;
  const id = h.id("chart", options.key);
  const sceneAt = remembered((width, height): Scene => ({
    ...options,
    id,
    plot: plotOf(options, width, height),
  }));

  return ChartFrame(h, {
    ...options,
    figures: figuresOf(options),
    count: options.slots.labels.length,
    draw: (view) => {
      const scene = sceneAt(view);
      const { plot } = scene;
      const pointed = pointedAt(plot, view);
      const x = pointed === null ? 0 : (plot.slots.centers[pointed.index] ?? 0);
      const content = pointed === null ? null : tooltip(pointed.index);
      return {
        drawn: h.g(
          h.lazy(Under, scene),
          pointed !== null && cursor === "band" ? Cursor(h, plot, x, cursor) : null,
          h.lazy(Over, scene),
          pointed !== null && cursor === "line" ? Cursor(h, plot, x, cursor) : null,
          pointed === null ? null : Dots(h, plot, series, pointed.index),
        ),
        shown:
          pointed === null || content === null
            ? null
            : { at: { x, y: pointed.y }, within: plot.box, content },
      };
    },
  });
};
