import { tidy } from "./number.ts";

export type Scale = (value: number) => number;

export const linear =
  ([low, high]: readonly [number, number], [from, to]: readonly [number, number]): Scale =>
  (value) =>
    high === low ? (from + to) / 2 : from + ((value - low) / (high - low)) * (to - from);

export interface Slots {
  readonly band: number;
  readonly centers: readonly number[];
}

export const bandSlots = (count: number, from: number, to: number): Slots => {
  const band = (to - from) / Math.max(1, count);

  return {
    band,
    centers: Array.from({ length: count }, (_, index) => from + (index + 0.5) * band),
  };
};

export const pointSlots = (count: number, from: number, to: number): Slots => {
  if (count <= 1) {
    return bandSlots(count, from, to);
  }

  const band = (to - from) / (count - 1);

  return { band, centers: Array.from({ length: count }, (_, index) => from + index * band) };
};

export const placedSlots = (places: readonly number[], from: number, to: number): Slots => {
  const place = linear([places[0] ?? 0, places.at(-1) ?? 0], [from, to]);

  return { band: 0, centers: places.map((each) => place(each)) };
};

const easyStep = (rough: number, coarser: number, whole: boolean) => {
  const digits = Math.floor(Math.log10(rough)) + 1;
  const power = 10 ** digits;
  const grain = digits === 1 ? 0.1 : 0.05;
  const step = tidy((Math.ceil(tidy(rough / power / grain)) + coarser) * grain * power);

  return whole ? Math.ceil(step) : step;
};

const TICKS = 5;

const around = (value: number) => {
  const middle = value === 0 ? 2 : Math.floor(value);

  return Array.from({ length: TICKS }, (_, index) => middle + index - 2);
};

export const niceTicks = (low: number, high: number, whole = false): readonly number[] => {
  if (low === high) {
    return around(low);
  }

  for (let coarser = 0; ; coarser += 1) {
    const step = easyStep((high - low) / (TICKS - 1), coarser, whole);
    const mean = (low + high) / 2;
    const middle = low <= 0 && high >= 0 ? 0 : tidy(mean - (mean % step));
    const below = Math.max(0, Math.ceil(tidy((middle - low) / step)));
    const above = Math.max(0, Math.ceil(tidy((high - middle) / step)));
    const spare = TICKS - 1 - below - above;

    if (spare >= 0) {
      const first = high > 0 ? below : below + spare;

      return Array.from({ length: TICKS }, (_, index) => tidy(middle + (index - first) * step));
    }
  }
};
