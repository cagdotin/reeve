import { px } from "./number.ts";

export interface BarSlot {
  readonly offset: number;
  readonly width: number;
}

const GAP = 4;

const sized = (count: number, band: number, size: number): readonly BarSlot[] => {
  const gap = count * size + (count - 1) * GAP >= band ? 0 : GAP;
  const width = count * size >= band ? (band / count) * 0.9 : size;
  const offset = (band - count * width - (count - 1) * gap) / 2;

  return Array.from({ length: count }, (_, index) => ({
    offset: offset + index * (width + gap),
    width,
  }));
};

export const barSlots = (
  count: number,
  band: number,
  { size, most }: { readonly size?: number | undefined; readonly most?: number | undefined },
): readonly BarSlot[] => {
  if (size !== undefined) {
    return sized(count, band, size);
  }

  const margin = band / 10;
  const room = band - 2 * margin;
  const gap = room - (count - 1) * GAP <= 0 ? 0 : GAP;
  const exact = (room - (count - 1) * gap) / count;
  const full = exact > 1 ? Math.floor(exact) : exact;
  const width = most === undefined ? full : Math.min(full, most);
  const offset = (band - count * width - (count - 1) * gap) / 2;

  return Array.from({ length: count }, (_, index) => ({
    offset: offset + index * (width + gap),
    width,
  }));
};

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type Corners = readonly [
  topLeft: number,
  topRight: number,
  bottomRight: number,
  bottomLeft: number,
];

const corner = (radius: number, x: number, y: number) =>
  radius === 0 ? "" : `A${px(radius)},${px(radius)} 0 0 1 ${px(x)},${px(y)}`;

export const boxPath = ({ x, y, width, height }: Box, corners: Corners) => {
  const most = Math.min(width, height) / 2;
  const [topLeft, topRight, bottomRight, bottomLeft] = corners.map((each) => Math.min(each, most));
  const [a = 0, b = 0, c = 0, d = 0] = [topLeft, topRight, bottomRight, bottomLeft];
  const right = x + width;
  const bottom = y + height;

  return [
    `M${px(x + a)},${px(y)}H${px(right - b)}`,
    corner(b, right, y + b),
    `V${px(bottom - c)}`,
    corner(c, right - c, bottom),
    `H${px(x + d)}`,
    corner(d, x, bottom - d),
    `V${px(y + a)}`,
    corner(a, x + a, y),
    "Z",
  ].join("");
};
