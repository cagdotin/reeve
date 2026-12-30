export const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);

export const tidy = (value: number) => Number(value.toPrecision(12));

export const px = (value: number) => String(Math.round(value * 100) / 100);

export const sum = (values: readonly number[]) => {
  let total = 0;

  for (const value of values) {
    total += value;
  }

  return total;
};

export const extent = (values: Iterable<number | null>): readonly [number, number] | null => {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;

  for (const value of values) {
    if (value !== null && Number.isFinite(value)) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  }

  return low > high ? null : [low, high];
};
