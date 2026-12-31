import { Schema } from "effect";
import type { Widget } from "@reeve/contract/catalog";
import { boxOf, COLUMNS, compact, placeBox, readingOrder } from "./grid-layout.ts";
import type { Box, Size } from "./grid-layout.ts";

export const ROW = 100;

export const GAP = 12;

const NARROW = 720;

const PointSchema = Schema.Struct({ x: Schema.Finite, y: Schema.Finite });

export const DragKindSchema = Schema.Literals(["move", "resize"]);

export const DragSchema = Schema.Struct({
  id: Schema.String,
  kind: DragKindSchema,
  from: PointSchema,
  to: PointSchema,
});

export type Drag = typeof DragSchema.Type;

export const isNarrow = (width: number) => width > 0 && width < NARROW;

export const columnWidth = (width: number) => (width - GAP * (COLUMNS - 1)) / COLUMNS;

export interface Frame {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export const heightOf = (rows: number) => rows * ROW + (rows - 1) * GAP;

export const frameOf = (box: Box, column: number): Frame => ({
  left: box.x * (column + GAP),
  top: box.y * (ROW + GAP),
  width: box.w * column + (box.w - 1) * GAP,
  height: heightOf(box.h),
});

export const gridHeight = (layout: readonly Box[]) =>
  Math.max(0, ...layout.map(({ h, y }) => y + h)) * (ROW + GAP) - GAP;

const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

const shiftOf = ({ from, to }: Drag) => ({ dx: to.x - from.x, dy: to.y - from.y });

const draggedBox = (drag: Drag, origin: Box, column: number, min: Size): Box => {
  const { dx, dy } = shiftOf(drag);
  const columns = dx / (column + GAP);
  const rows = dy / (ROW + GAP);
  return drag.kind === "move"
    ? {
        ...origin,
        x: between(Math.round(origin.x + columns), 0, COLUMNS - origin.w),
        y: Math.max(Math.round(origin.y + rows), 0),
      }
    : {
        ...origin,
        w: Math.min(Math.max(Math.round(origin.w + columns), min.w), COLUMNS - origin.x),
        h: Math.max(Math.round(origin.h + rows), min.h),
      };
};

export const layoutDuring = (
  layout: readonly Box[],
  drag: Drag,
  column: number,
  min: Size,
): readonly Box[] => {
  const origin = layout.find(({ id }) => id === drag.id);
  return origin === undefined ? layout : placeBox(layout, draggedBox(drag, origin, column, min));
};

export const heldFrame = (origin: Box, drag: Drag, column: number): Frame => {
  const frame = frameOf(origin, column);
  const { dx, dy } = shiftOf(drag);
  return drag.kind === "move"
    ? { ...frame, left: frame.left + dx, top: frame.top + dy }
    : {
        ...frame,
        width: Math.max(frame.width + dx, column),
        height: Math.max(frame.height + dy, ROW),
      };
};

export const layoutOf = (
  widgets: readonly Widget[],
  pending: readonly Box[] | null,
): readonly Box[] => {
  const saved = widgets.map(boxOf);
  return pending === null
    ? compact(saved)
    : compact(saved.map((box) => pending.find(({ id }) => id === box.id) ?? box));
};

export const describeBox = (layout: readonly Box[], id: string, narrow: boolean): string => {
  const box = layout.find((each) => each.id === id);
  if (box === undefined) {
    return "";
  }
  return narrow
    ? `Position ${readingOrder(layout).findIndex((each) => each.id === id) + 1} of ${layout.length}`
    : `Row ${box.y + 1}, column ${box.x + 1}, ${box.w} columns wide, ${box.h} rows tall`;
};
