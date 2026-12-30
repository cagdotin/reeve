import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { widget } from "#testing/fixtures";
import {
  columnWidth,
  describeBox,
  frameOf,
  GAP,
  gridHeight,
  heldFrame,
  isNarrow,
  layoutDuring,
  layoutOf,
  ROW,
} from "./grid-drag.ts";
import type { Drag } from "./grid-drag.ts";
import { changedBoxes, COLUMNS, compact } from "./grid-layout.ts";
import type { Box } from "./grid-layout.ts";

const WIDTH = 1188;

const COLUMN = columnWidth(WIDTH);

const MIN = { w: 3, h: 2 };

const box = (id: string, x: number, y: number, w: number, h: number): Box => ({ id, x, y, w, h });

const between = (minimum: number, maximum: number) =>
  Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum, maximum })));

const Place = Schema.Struct({
  x: between(0, COLUMNS - 1),
  w: between(3, COLUMNS),
  h: between(2, 5),
});

const Sizes = Schema.Array(Place).pipe(Schema.check(Schema.isMinLength(1), Schema.isMaxLength(7)));

const Travel = Schema.Struct({
  kind: Schema.Literals(["move", "resize"]),
  dx: between(-2000, 2000),
  dy: between(-2000, 2000),
});

const stacked = (sizes: typeof Sizes.Type) => {
  const layout: Box[] = [];

  for (const [index, { h, w, x }] of sizes.entries()) {
    const floor = Math.max(0, ...layout.map((each) => each.y + each.h));

    layout.push(box(String(index), Math.min(x, COLUMNS - w), floor, w, h));
  }

  return compact(layout);
};

const dragOf = ({ dx, dy, kind }: typeof Travel.Type): Drag => ({
  id: "0",
  kind,
  from: { x: 100, y: 100 },
  to: { x: 100 + dx, y: 100 + dy },
});

const cells = ({ h, w, x, y }: Box) =>
  Array.from({ length: w * h }, (_, cell) => `${x + (cell % w)}:${y + Math.floor(cell / w)}`);

describe("dragging", () => {
  it.prop(
    "never overlaps, leaves the grid or goes below a widget's least size",
    [Sizes, Travel],
    ([sizes, travel]) => {
      const next = layoutDuring(stacked(sizes), dragOf(travel), COLUMN, MIN);
      const taken = next.flatMap(cells);

      expect(new Set(taken).size).toBe(taken.length);
      expect(next.every(({ w, x }) => x >= 0 && x + w <= COLUMNS)).toBe(true);
      expect(next.every(({ h, w }) => w >= MIN.w && h >= MIN.h)).toBe(true);
    },
  );

  it.prop(
    "keeps every widget, and changes only the size of the one resized",
    [Sizes, Travel],
    ([sizes, travel]) => {
      const before = stacked(sizes);
      const next = layoutDuring(before, dragOf(travel), COLUMN, MIN);

      const resized = before.flatMap(({ h, id, w }) => {
        const now = next.find((each) => each.id === id);

        return now?.w === w && now.h === h ? [] : [id];
      });

      expect(next.map(({ id }) => id).toSorted()).toEqual(before.map(({ id }) => id).toSorted());
      expect(resized.filter((id) => travel.kind === "move" || id !== "0")).toEqual([]);
    },
  );

  it.prop("a press that goes nowhere changes nothing", [Sizes, Travel], ([sizes, { kind }]) => {
    const before = stacked(sizes);

    expect(
      changedBoxes(before, layoutDuring(before, dragOf({ kind, dx: 0, dy: 0 }), COLUMN, MIN)),
    ).toEqual([]);
  });

  it("snaps to the nearest cell while the card follows the pointer", () => {
    const origin = box("0", 0, 0, 6, 3);
    const drag = dragOf({ kind: "move", dx: 3 * (COLUMN + GAP) + 20, dy: ROW * 0.4 });

    expect(layoutDuring([origin], drag, COLUMN, MIN)).toEqual([box("0", 3, 0, 6, 3)]);
    expect(heldFrame(origin, drag, COLUMN)).toEqual({
      ...frameOf(origin, COLUMN),
      left: 3 * (COLUMN + GAP) + 20,
      top: ROW * 0.4,
    });
  });
});

describe("the grid's measures", () => {
  it("fills its width with twelve columns", () => {
    const { left, width } = frameOf(box("a", 6, 0, 6, 1), COLUMN);

    expect(left + width).toBeCloseTo(WIDTH);
    expect(gridHeight([box("a", 0, 0, 6, 3), box("b", 0, 3, 6, 2)])).toBe(5 * ROW + 4 * GAP);
  });

  it("stacks widgets below 720px, and waits for its width", () => {
    expect([0, 390, 719, 720].map(isNarrow)).toEqual([false, true, true, false]);
  });
});

const tile = (id: string, y: number) => widget("account-balances", { id, y, width: 6 });

describe("layoutOf", () => {
  it("shows a layout being saved, with widgets added or removed meanwhile", () => {
    const pending = [box("b", 0, 0, 6, 2), box("gone", 0, 2, 6, 2), box("a", 0, 4, 6, 2)];

    expect(layoutOf([tile("a", 0), tile("b", 2), tile("c", 9)], pending)).toEqual([
      box("b", 0, 0, 6, 2),
      box("a", 0, 2, 6, 2),
      box("c", 0, 4, 6, 2),
    ]);
  });
});

describe("describeBox", () => {
  const layout = [box("a", 0, 0, 6, 3), box("b", 6, 0, 6, 3)];

  it("says a widget's cell, or its place in a phone's column", () => {
    expect(describeBox(layout, "b", false)).toBe("Row 1, column 7, 6 columns wide, 3 rows tall");
    expect(describeBox(layout, "b", true)).toBe("Position 2 of 2");
    expect(describeBox(layout, "gone", true)).toBe("");
  });
});
