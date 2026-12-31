import { Schema } from "effect";
import { nudge, swapWithNeighbour } from "./grid-layout.ts";
import type { Box, Direction, Size } from "./grid-layout.ts";

export const ArrangementSchema = Schema.Struct({
  stacked: Schema.Boolean,
  first: Schema.Boolean,
  last: Schema.Boolean,
});

export type Arrangement = typeof ArrangementSchema.Type;

export const DirectionSchema = Schema.Literals(["up", "down", "left", "right"]);

const ARROWS = new Map<string, Direction>([
  ["ArrowUp", "up"],
  ["ArrowDown", "down"],
  ["ArrowLeft", "left"],
  ["ArrowRight", "right"],
]);

export const directionOf = (key: string): Direction | undefined => ARROWS.get(key);

export interface Arrow {
  readonly id: string;
  readonly direction: Direction;
  readonly resize: boolean;
  readonly stacked: boolean;
  readonly min: Size;
}

export const arrowed = (
  layout: readonly Box[],
  { direction, id, min, resize, stacked }: Arrow,
): readonly Box[] => {
  if (!stacked) {
    return nudge(layout, id, resize ? "resize" : "move", direction, min);
  }

  return direction === "up" || direction === "down"
    ? swapWithNeighbour(layout, id, direction)
    : layout;
};
