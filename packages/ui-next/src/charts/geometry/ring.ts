import { px, sum } from "./number.ts";
import type { Point } from "./path.ts";

export interface Slice {
  readonly from: number;
  readonly to: number;
}

export interface Ring {
  readonly center: Point;
  readonly inner: number;
  readonly outer: number;
  readonly slices: readonly Slice[];
}

const TURN = 2 * Math.PI;

const MARGIN = 5;

export const ringSlices = (values: readonly number[], width: number, height: number): Ring => {
  const total = sum(values.map((value) => Math.max(0, value)));
  const radius = Math.max(0, Math.min(width, height) / 2 - MARGIN);
  let from = 0;

  const slices = values.map((value): Slice => {
    const start = from;
    from += total === 0 ? 0 : (Math.max(0, value) / total) * TURN;

    return { from: start, to: from };
  });

  return {
    center: { x: width / 2, y: height / 2 },
    inner: radius * 0.58,
    outer: radius * 0.9,
    slices,
  };
};

const onRing = ({ center }: Ring, radius: number, angle: number): Point => ({
  x: center.x + radius * Math.cos(angle),
  y: center.y - radius * Math.sin(angle),
});

export const sliceMiddle = (ring: Ring, { from, to }: Slice) =>
  onRing(ring, (ring.inner + ring.outer) / 2, (from + to) / 2);

const at = ({ x, y }: Point) => `${px(x)},${px(y)}`;

const arc = (ring: Ring, radius: number, from: number, to: number) => {
  const middle = onRing(ring, radius, (from + to) / 2);
  const turn = `A${px(radius)},${px(radius)} 0 0 ${to > from ? 0 : 1} `;

  return `${turn}${at(middle)}${turn}${at(onRing(ring, radius, to))}`;
};

export const slicePath = (ring: Ring, { from, to }: Slice) => {
  if (to === from) {
    return "";
  }

  const { inner, outer } = ring;

  return [
    `M${at(onRing(ring, outer, from))}${arc(ring, outer, from, to)}`,
    to - from > TURN - 1e-9 ? "ZM" : "L",
    `${at(onRing(ring, inner, to))}${arc(ring, inner, to, from)}Z`,
  ].join("");
};

export const sliceAt = ({ center, inner, outer, slices }: Ring, point: Point): number | null => {
  const across = point.x - center.x;
  const up = center.y - point.y;
  const distance = Math.hypot(across, up);
  const angle = (Math.atan2(up, across) + TURN) % TURN;
  const found = slices.findIndex(({ from, to }) => angle >= from && angle < to);

  return distance < inner || distance > outer || found === -1 ? null : found;
};
