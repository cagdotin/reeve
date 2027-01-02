import { extent } from "./number.ts";

export const trendHeights = (values: readonly number[], expected: number) => {
  const [low, high] = extent([...values, expected]) ?? [0, 0];
  const span = Math.max(high - low, expected / 5, 1);
  const middle = (high + low) / 2;
  const y = (value: number) => 50 - ((value - middle) / span) * 80;
  return { heights: values.map(y), level: y(expected) };
};
