import type { Mark, Series } from "../series.ts";
import { barSlots } from "./bars.ts";
import type { BarSlot, Box } from "./bars.ts";
import { clamp, extent } from "./number.ts";
import type { Edge, Point } from "./path.ts";
import { bandSlots, linear, niceTicks, placedSlots, pointSlots } from "./scale.ts";
import type { Scale, Slots } from "./scale.ts";
import { stackedBySign, stackedInOrder } from "./stack.ts";
import type { Span, Values } from "./stack.ts";
import { LABEL_SIZE, shorten, textWidth, thinned } from "./text.ts";

export interface SlotAxis {
  readonly labels: readonly string[];
  readonly places?: readonly number[];
  readonly gap?: number;
  readonly every?: boolean;
}

export interface ValueAxis {
  readonly format: (value: number) => string;
  readonly from?: "zero" | "data";
  readonly ticks?: readonly number[];
  readonly whole?: boolean;
  readonly width?: number;
}

export interface Margin {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface PlotOptions {
  readonly slots: SlotAxis;
  readonly values: ValueAxis;
  readonly series: readonly Series[];
  readonly marks?: readonly Mark[];
  readonly compact?: boolean;
  readonly margin?: Partial<Margin>;
}

export interface AxisLabel {
  readonly key: string;
  readonly text: string;
  readonly at: number;
  readonly size: number;
}

export interface Plot {
  readonly box: Box;
  readonly bottom: number;
  readonly slots: Slots;
  readonly bars: ReadonlyMap<string, BarSlot>;
  readonly spans: ReadonlyMap<string, readonly Span[]>;
  readonly ticks: readonly number[];
  readonly domain: readonly [number, number];
  readonly y: Scale;
  readonly slotLabels: readonly AxisLabel[];
  readonly valueLabels: readonly AxisLabel[];
}

const AXIS_WIDTH = 52;

const AXIS_HEIGHT = 30;

const LINE_HEIGHT = 20;

const MARGIN: Margin = { top: 4, right: 4, bottom: 0, left: 0 };

const stackOf = (series: Series) =>
  series.kind === "bar" || series.kind === "area" ? series.stack : undefined;

const spansOf = (series: readonly Series[]): ReadonlyMap<string, readonly Span[]> => {
  const solid = series.filter((each) => each.kind === "bar" || each.kind === "area");
  const groups = Map.groupBy(solid, (each) => `${each.kind}:${stackOf(each) ?? each.key}`);

  return new Map(
    [...groups.values()].flatMap((group) => {
      const rows = group.map((each) => each.values);
      const spans = group[0]?.kind === "bar" ? stackedBySign(rows) : stackedInOrder(rows);

      return group.map((each, index) => [each.key, spans[index] ?? []] as const);
    }),
  );
};

const reached = (series: Series, spans: readonly Span[]): Values => {
  if (series.kind === "line") {
    return series.values;
  }

  if (series.kind === "range") {
    return [...series.low, ...series.high];
  }

  return spans.map(([, to], index) => (series.values[index] === null ? null : to));
};

const domainOf = (
  { series, values, marks = [] }: PlotOptions,
  spans: ReadonlyMap<string, readonly Span[]>,
): readonly [number, number] => {
  const stretched = marks.flatMap((mark) =>
    mark.at === "value" && mark.stretches === true ? [mark.value] : [],
  );

  const drawn = series.flatMap((each) => extent(reached(each, spans.get(each.key) ?? [])) ?? []);

  const hasBars = series.some((each) => each.kind === "bar");

  const reachesUp = drawn.some((value) => value > 0);

  const zero = hasBars || drawn.length === 0 || (values.from !== "data" && reachesUp) ? [0] : [];

  return extent([...drawn, ...stretched, ...zero]) ?? [0, 0];
};

const barsOf = (series: readonly Series[], band: number): ReadonlyMap<string, BarSlot> => {
  const bars = series.filter((each) => each.kind === "bar");
  const groups = [...Map.groupBy(bars, (each) => each.stack ?? each.key).values()];
  const [first] = bars;

  const slots = barSlots(groups.length, band, { size: first?.size, most: first?.most });

  return new Map(
    groups.flatMap((group, index) => {
      const slot = slots[index];

      return slot === undefined ? [] : group.map((each) => [each.key, slot] as const);
    }),
  );
};

const slotsOf = ({ slots, series }: PlotOptions, from: number, to: number) => {
  if (slots.places !== undefined) {
    return placedSlots(slots.places, from, to);
  }

  return series.some((each) => each.kind === "bar")
    ? bandSlots(slots.labels.length, from, to)
    : pointSlots(slots.labels.length, from, to);
};

const LABEL_GAP = 12;

const VALUE_GAP = 5;

const slotLabelsOf = (axis: SlotAxis, { band, centers }: Slots, width: number) => {
  const labels = axis.labels.map((text, index): AxisLabel => ({
    key: String(index),
    text,
    at: centers[index] ?? 0,
    size: textWidth(text),
  }));

  if (axis.every !== true) {
    return thinned(labels, width, axis.gap ?? LABEL_GAP);
  }

  const room = band - LABEL_SIZE / 2;

  return labels.every((label) => label.size <= room)
    ? labels
    : labels.map((label) => ({ ...label, text: shorten(label.text, room) }));
};

const valueLabelsOf = (
  ticks: readonly number[],
  y: Scale,
  format: (value: number) => string,
  height: number,
) => {
  const rising = ticks.map((value) => ({
    key: String(value),
    text: format(value),
    at: height - y(value),
    size: LINE_HEIGHT,
  }));

  return thinned(rising, height, VALUE_GAP).map((label) => ({ ...label, at: height - label.at }));
};

export const plotOf = (options: PlotOptions, width: number, height: number): Plot => {
  const { slots: axis, values, compact = false } = options;
  const margin = { ...MARGIN, ...options.margin };
  const x = margin.left + (compact ? 0 : (values.width ?? AXIS_WIDTH));

  const box: Box = {
    x,
    y: margin.top,
    width: Math.max(0, width - x - margin.right),
    height: Math.max(0, height - margin.top - margin.bottom - (compact ? 0 : AXIS_HEIGHT)),
  };

  const bottom = box.y + box.height;
  const spans = spansOf(options.series);
  const ticks = values.ticks ?? niceTicks(...domainOf(options, spans), values.whole);
  const domain = [ticks[0] ?? 0, ticks.at(-1) ?? 0] as const;
  const y = linear(domain, [bottom, box.y]);
  const slots = slotsOf(options, box.x, box.x + box.width);

  return {
    box,
    bottom,
    slots,
    bars: barsOf(options.series, slots.band),
    spans,
    ticks,
    domain,
    y,
    slotLabels: compact ? [] : slotLabelsOf(axis, slots, width),
    valueLabels: compact ? [] : valueLabelsOf(ticks, y, values.format, height),
  };
};

export const linePoints = (
  { slots, y }: Plot,
  values: Values,
  bridged = false,
): readonly (Point | null)[] => {
  const points = slots.centers.map((x, index) => {
    const value = values[index] ?? null;

    return value === null ? null : { x, y: y(value) };
  });

  return bridged ? points.filter((point) => point !== null) : points;
};

export const areaEdges = (
  { slots, y, domain, spans }: Plot,
  key: string,
  values: Values,
): readonly (Edge | null)[] => {
  const drawn = spans.get(key) ?? [];

  return slots.centers.map((x, index) => {
    const [from, to] = drawn[index] ?? [0, 0];

    return (values[index] ?? null) === null
      ? null
      : { x, top: y(to), bottom: y(clamp(from, ...domain)) };
  });
};

export interface DrawnBar {
  readonly index: number;
  readonly box: Box;
  readonly up: boolean;
}

export const barBoxes = ({ slots, bars, spans, y }: Plot, key: string): readonly DrawnBar[] => {
  const slot = bars.get(key);

  if (slot === undefined) {
    return [];
  }

  return (spans.get(key) ?? []).flatMap(([from, to], index) => {
    const x = (slots.centers[index] ?? 0) - slots.band / 2 + slot.offset;
    const height = Math.abs(y(from) - y(to));

    return height === 0
      ? []
      : [
          {
            index,
            up: to >= from,
            box: { x, y: Math.min(y(from), y(to)), width: slot.width, height },
          },
        ];
  });
};
