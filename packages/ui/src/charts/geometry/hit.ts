import type { Box } from "./bars.ts";
import type { Point } from "./path.ts";

export const inside = ({ x, y, width, height }: Box, point: Point) =>
  point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;

export const nearest = (centers: readonly number[], at: number): number | null => {
  let low = 0;
  let high = centers.length - 1;

  if (high < 0) {
    return null;
  }

  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);

    if ((centers[middle] ?? 0) <= at) {
      low = middle;
    } else {
      high = middle;
    }
  }

  return at - (centers[low] ?? 0) <= (centers[high] ?? 0) - at ? low : high;
};

const TIP_GAP = 10;

const FLIP = 9999;

const placed = (at: number, start: number, length: number) => {
  const after = `${Math.round(at + TIP_GAP)}px`;
  const end = `${Math.round(start + length)}px`;
  const back = `100% + ${2 * TIP_GAP}px`;
  const shift = `clamp(-1 * (${back}), (${end} - ${after} - 100%) * ${FLIP}, 0px)`;

  return `max(${Math.round(start)}px, ${after} + ${shift})`;
};

export const tooltipTransform = (point: Point, { x, y, width, height }: Box) =>
  `translate(${placed(point.x, x, width)}, ${placed(point.y, y, height)})`;
