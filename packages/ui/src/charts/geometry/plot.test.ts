import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Series } from "../series.ts";
import type { Box } from "./bars.ts";
import { bends, drawnIndices, runs } from "./path.ts";
import type { Point } from "./path.ts";
import { areaEdges, barBoxes, linePoints, plotOf } from "./plot.ts";
import type { PlotOptions } from "./plot.ts";
import { sum } from "./number.ts";

const Amount = Schema.Int.check(Schema.isBetween({ minimum: -9_000_000, maximum: 9_000_000 }));

const Row = Schema.Struct({
  bar: Amount,
  otherBar: Amount,
  area: Amount,
  otherArea: Amount,
  line: Schema.NullOr(Amount),
  spread: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 900_000 })),
});

const Rows = Schema.Array(Row).check(Schema.isMinLength(1), Schema.isMaxLength(40));

const Room = Schema.Struct({
  width: Schema.Int.check(Schema.isBetween({ minimum: 80, maximum: 1600 })),
  height: Schema.Int.check(Schema.isBetween({ minimum: 60, maximum: 700 })),
  compact: Schema.Boolean,
  from: Schema.Literals(["zero", "data"]),
});

const seriesOf = (rows: typeof Rows.Type): readonly Series[] => [
  {
    kind: "bar",
    key: "bar",
    label: "Bar",
    color: "red",
    stack: "bars",
    values: rows.map((row) => row.bar),
  },
  {
    kind: "bar",
    key: "otherBar",
    label: "Other bar",
    color: "red",
    stack: "bars",
    values: rows.map((row) => row.otherBar),
  },
  {
    kind: "area",
    key: "area",
    label: "Area",
    color: "red",
    stack: "areas",
    values: rows.map((row) => row.area),
  },
  {
    kind: "area",
    key: "otherArea",
    label: "Other area",
    color: "red",
    stack: "areas",
    values: rows.map((row) => row.otherArea),
  },
  { kind: "line", key: "line", label: "Line", color: "red", values: rows.map((row) => row.line) },
  {
    kind: "range",
    key: "range",
    label: "Range",
    color: "red",
    low: rows.map((row) => row.bar - row.spread),
    high: rows.map((row) => row.bar + row.spread),
    fill: 0.2,
  },
];

const optionsFor = (
  series: readonly Series[],
  count: number,
  { compact, from }: Pick<typeof Room.Type, "compact" | "from">,
): PlotOptions => ({
  slots: { labels: Array.from({ length: count }, (_, index) => `Slot ${index}`) },
  values: { format: String, from },
  series,
  compact,
});

const SLACK = 1e-6;

const holds = ({ x, y, width, height }: Box, point: Point) =>
  point.x >= x - SLACK &&
  point.x <= x + width + SLACK &&
  point.y >= y - SLACK &&
  point.y <= y + height + SLACK;

const curvePoints = (points: readonly (Point | null)[]) =>
  runs(points).flatMap((run) => [...run, ...bends(run).flatMap(({ start, end }) => [start, end])]);

describe("a plot", () => {
  it.prop("draws no line, area, range or bar outside its box", [Rows, Room], ([rows, room]) => {
    const series = seriesOf(rows);
    const plot = plotOf(optionsFor(series, rows.length, room), room.width, room.height);

    const edges = ["area", "otherArea"].flatMap((key, index) =>
      areaEdges(
        plot,
        key,
        rows.map((row) => (index === 0 ? row.area : row.otherArea)),
      ),
    );

    const drawn = [
      ...curvePoints(
        linePoints(
          plot,
          rows.map((row) => row.line),
        ),
      ),
      ...curvePoints(
        linePoints(
          plot,
          rows.map((row) => row.bar + row.spread),
        ),
      ),
      ...edges.flatMap((edge) =>
        edge === null
          ? []
          : [
              { x: edge.x, y: edge.top },
              { x: edge.x, y: edge.bottom },
            ],
      ),
      ...["bar", "otherBar"].flatMap((key) =>
        barBoxes(plot, key).flatMap(({ box }) => [
          { x: box.x, y: box.y },
          { x: box.x + box.width, y: box.y + box.height },
        ]),
      ),
    ];

    assert.isAtMost(plot.bottom + (room.compact ? 0 : 30), room.height);

    for (const point of drawn) {
      assert.isTrue(holds(plot.box, point), `${JSON.stringify(point)} in the plot`);
    }
  });

  it.prop(
    "stands every bar stack on zero and sums it to its parts",
    [Rows, Room],
    ([rows, room]) => {
      const plot = plotOf(
        optionsFor(seriesOf(rows), rows.length, { ...room, from: "zero" }),
        room.width,
        room.height,
      );

      const perUnit = plot.box.height / (plot.domain[1] - plot.domain[0]);
      const boxes = [...barBoxes(plot, "bar"), ...barBoxes(plot, "otherBar")];

      for (const [index, row] of rows.entries()) {
        const stack = boxes.filter((bar) => bar.index === index);
        const heights = sum(stack.map(({ box }) => box.height));

        assert.closeTo(heights, (Math.abs(row.bar) + Math.abs(row.otherBar)) * perUnit, 1e-3);

        for (const up of [true, false]) {
          const side = stack.filter((bar) => bar.up === up);
          const foot = side.map(({ box }) => (up ? box.y + box.height : box.y));

          if (foot.length > 0) {
            assert.closeTo(up ? Math.max(...foot) : Math.min(...foot), plot.y(0), 1e-3);
          }
        }
      }
    },
  );

  it.prop("rests all-positive values on the baseline", [Rows, Room], ([rows, room]) => {
    const values = rows.map((row) => Math.abs(row.bar));

    const plot = plotOf(
      optionsFor(
        [{ kind: "line", key: "line", label: "Line", color: "red", values }],
        rows.length,
        {
          ...room,
          from: "zero",
        },
      ),
      room.width,
      room.height,
    );

    if (values.some((value) => value > 0)) {
      assert.closeTo(plot.y(0), plot.bottom, 1e-6);
    }
  });

  it.prop("keeps labels apart and on the drawing", [Rows, Room], ([rows, room]) => {
    const plot = plotOf(
      optionsFor(seriesOf(rows), rows.length, { ...room, compact: false }),
      room.width,
      room.height,
    );

    for (const [labels, end] of [
      [plot.slotLabels, room.width],
      [plot.valueLabels.toReversed(), room.height],
    ] as const) {
      let from = 0;

      for (const { at, size } of labels) {
        assert.isAtLeast(at - size / 2, from - SLACK);
        from = at + size / 2;
      }

      assert.isAtMost(from, end + SLACK);
    }
  });

  it("widens the domain for a reference value only when asked", () => {
    const line = {
      kind: "line",
      key: "line",
      label: "",
      color: "red",
      values: [200, 210],
    } as const;

    const options = optionsFor([line], 2, { compact: true, from: "data" });
    const mark = { at: "value", value: 100, color: "red" } as const;

    assert.isAbove(plotOf({ ...options, marks: [mark] }, 200, 100).domain[0], 100);

    assert.isAtMost(
      plotOf({ ...options, marks: [{ ...mark, stretches: true }] }, 200, 100).domain[0],
      100,
    );
  });

  it("shortens names that would run into each other when every slot is named", () => {
    const labels = ["Groceries", "Rent & utilities", "Subscriptions"];

    const named = (width: number) =>
      plotOf(
        {
          slots: { labels, every: true },
          values: { format: String },
          series: [{ kind: "bar", key: "bar", label: "", color: "red", values: [1, 2, 3] }],
        },
        width,
        200,
      ).slotLabels.map((label) => label.text);

    assert.deepStrictEqual(named(600), labels);
    assert.deepStrictEqual(named(240), ["Groceries", "Rent & uti…", "Subscript…"]);
  });
});

const reach = (all: readonly (Point | null)[]) => {
  const ys = all.flatMap((point) => (point === null ? [] : [point.y]));

  return [Math.min(...ys), Math.max(...ys)];
};

describe("a long line", () => {
  const Heights = Schema.Array(Schema.NullOr(Amount)).check(
    Schema.isMinLength(400),
    Schema.isMaxLength(900),
  );

  it.prop(
    "keeps its ends, extremes and gaps when points outnumber pixels",
    [Heights],
    ([heights]) => {
      const width = 60;

      const points = heights.map((y, index) =>
        y === null ? null : { x: (index / heights.length) * width, y },
      );

      const kept = drawnIndices(points, width);
      const drawn = kept.map((index) => points[index] ?? null);

      assert.deepStrictEqual(reach(drawn), reach(points));

      assert.strictEqual(
        drawn.filter((point) => point === null).length,
        points.filter((point) => point === null).length,
      );

      assert.strictEqual(kept[0], 0);
      assert.strictEqual(kept.at(-1), points.length - 1);
    },
  );
});
