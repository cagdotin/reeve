import type { Html } from "effect/ui/html";
import { barSlots, boxPath } from "./geometry/bars.ts";
import { inside, nearest } from "./geometry/hit.ts";
import { extent, px } from "./geometry/number.ts";
import { bandSlots, linear, niceTicks } from "./geometry/scale.ts";
import { LABEL_SIZE, textWidth, thinned, wrapped } from "./geometry/text.ts";
import type { Tip } from "./parts.ts";
import { ChartFrame, remembered } from "./state.ts";
import type { ChartFrameOptions, ChartView } from "./state.ts";
import { CHROME } from "./theme.ts";

export interface RowsOptions<M, R> extends ChartFrameOptions {
  readonly rows: readonly {
    readonly key: string;
    readonly label: string;
    readonly value: number;
  }[];
  readonly color: string;
  readonly format: (value: number) => string;
  readonly tooltip: Tip<M, R>;
}

const LABELS = 140;

const TOP = 4;

const RIGHT = 12;

const AXIS = 30;

const THICKEST = 20;

const LINE = LABEL_SIZE;

const LINE_KEYS = ["first", "second", "third"];

export const rowsHeight = (count: number) => 48 + count * 30;

export const rowsLayout = (
  rows: readonly { readonly label: string; readonly value: number }[],
  width: number,
  height: number,
) => {
  const box = {
    x: LABELS,
    y: TOP,
    width: Math.max(0, width - LABELS - RIGHT),
    height: Math.max(0, height - TOP - AXIS),
  };

  const [low, high] = extent([0, ...rows.map((row) => row.value)]) ?? [0, 0];
  const ticks = niceTicks(low, high);
  const x = linear([ticks[0] ?? 0, ticks.at(-1) ?? 0], [box.x, box.x + box.width]);
  const { band, centers } = bandSlots(rows.length, box.y, box.y + box.height);
  const [slot = { offset: 0, width: 0 }] = barSlots(1, band, { most: THICKEST });

  return {
    box,
    ticks,
    x,
    band,
    centers,
    bars: rows.map(({ value }, index) => ({
      x: Math.min(x(0), x(value)),
      y: (centers[index] ?? 0) - band / 2 + slot.offset,
      width: Math.abs(x(value) - x(0)),
      height: slot.width,
    })),
  };
};

interface Scene extends Pick<RowsOptions<never, never>, "rows" | "color" | "format"> {
  readonly layout: ReturnType<typeof rowsLayout>;
  readonly width: number;
}

const Grid = <M>(h: Html.H<M>, { layout: { box, ticks, x } }: Scene) =>
  h.g
    .key("grid")
    .attrs({ stroke: CHROME.grid })
    .children(
      ticks.map((tick) =>
        h.line.key(String(tick)).attrs({
          x1: px(x(tick)),
          x2: px(x(tick)),
          y1: px(box.y),
          y2: px(box.y + box.height),
        }),
      ),
    );

const Marks = <M>(h: Html.H<M>, { rows, color, format, layout, width }: Scene) => {
  const { box, ticks, x, bars, centers } = layout;

  const labels = thinned(
    ticks.map((tick) => {
      const text = format(tick);

      return { key: `value-${tick}`, text, at: x(tick), size: textWidth(text) };
    }),
    width,
    5,
  );

  return h.g.key("marks").children(
    h.path.key("bars").attrs({
      d: bars
        .map((bar, index) =>
          boxPath(bar, (rows[index]?.value ?? 0) < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0]),
        )
        .join(""),
      fill: color,
    }),
    h.line.key("axis").attrs({
      x1: px(box.x),
      x2: px(box.x),
      y1: px(box.y),
      y2: px(box.y + box.height),
      stroke: CHROME.axis,
    }),
    h.g
      .key("labels")
      .attrs({ fill: CHROME.tick, "font-size": String(LABEL_SIZE) })
      .children(
        labels.map(({ key, text, at }) =>
          h.svgText
            .key(key)
            .attrs({
              x: px(at),
              y: px(box.y + box.height + 8 + LABEL_SIZE * 0.71),
              "text-anchor": "middle",
            })
            .children(text),
        ),
        rows.flatMap(({ key, label }, index) => {
          const lines = wrapped(label, LABELS - 8, LINE_KEYS.length);
          const top = (centers[index] ?? 0) - ((lines.length - 1) * LINE) / 2;

          return lines.map((line, place) =>
            h.svgText
              .key(`${key}-${LINE_KEYS[place] ?? line}`)
              .attrs({
                x: px(box.x - 8),
                y: px(top + place * LINE + LABEL_SIZE * 0.355),
                "text-anchor": "end",
              })
              .children(line),
          );
        }),
      ),
  );
};

const pointedAt = ({ layout: { box, centers } }: Scene, { pointer, index }: ChartView) => {
  if (pointer === null) {
    return index === null ? null : { index, x: box.x + box.width / 2 };
  }

  const found = inside(box, pointer) ? nearest(centers, pointer.y) : null;

  return found === null ? null : { index: found, x: pointer.x };
};

export const RowsChart = <M, R>(h: Html.H<M>, options: RowsOptions<M, R>) => {
  const { rows, color, format, tooltip } = options;

  const sceneAt = remembered((width, height): Scene => ({
    rows,
    color,
    format,
    width,
    layout: rowsLayout(rows, width, height),
  }));

  return ChartFrame(h, {
    ...options,
    count: rows.length,
    draw: (view) => {
      const scene = sceneAt(view);
      const { box, band, centers } = scene.layout;
      const pointed = pointedAt(scene, view);
      const y = pointed === null ? 0 : (centers[pointed.index] ?? 0);
      const content = pointed === null ? null : tooltip(pointed.index);

      return {
        drawn: h.g(
          h.lazy(Grid, scene),
          pointed === null
            ? null
            : h.rect.key("cursor").attrs({
                x: px(box.x),
                y: px(y - band / 2),
                width: px(box.width),
                height: px(band),
                fill: CHROME.grid,
                "fill-opacity": "0.5",
              }),
          h.lazy(Marks, scene),
        ),
        shown:
          pointed === null || content === null
            ? null
            : { at: { x: pointed.x, y }, within: box, content },
      };
    },
  });
};
