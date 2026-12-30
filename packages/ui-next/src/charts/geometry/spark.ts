import type { Point } from "./path.ts";
import { extent } from "./number.ts";

const INSET = 2;

export const sparkPoints = (
  values: readonly number[],
  width: number,
  height: number,
): readonly Point[] => {
  const [low, high] = extent(values) ?? [0, 0];
  const step = (width - 2 * INSET) / Math.max(1, values.length - 1);

  return values.map((value, index) => ({
    x: values.length === 1 ? width - INSET : INSET + index * step,
    y: high === low ? height / 2 : INSET + ((high - value) / (high - low)) * (height - 2 * INSET),
  }));
};

export const trendHeights = (values: readonly number[], expected: number) => {
  const [low, high] = extent([...values, expected]) ?? [0, 0];
  const span = Math.max(high - low, expected / 5, 1);
  const middle = (high + low) / 2;
  const y = (value: number) => 50 - ((value - middle) / span) * 80;

  return { heights: values.map(y), level: y(expected) };
};

export interface FlowStep {
  readonly arriving: number;
  readonly passing: number;
}

export const flowPaths = (steps: readonly FlowStep[]) => {
  const most = Math.max(1, steps[0]?.arriving ?? 0);
  const y = (count: number) => 100 - (count / most) * 94;
  const width = steps.length * 100;

  const edge = steps.map(({ arriving, passing }, index) => {
    const x = index * 100;

    return `C${x + 35},${y(arriving)} ${x + 65},${y(passing)} ${x + 100},${y(passing)}`;
  });

  return {
    width,
    passing: `M0,100 L0,${y(steps[0]?.arriving ?? 0)} ${edge.join(" ")} L${width},100 Z`,
    waiting: steps.flatMap(({ arriving, passing }, index) => {
      const x = index * 100;

      return arriving === passing
        ? []
        : [
            `M${x},${y(arriving)} L${x + 100},${y(arriving)} L${x + 100},${y(passing)} C${x + 65},${y(passing)} ${x + 35},${y(arriving)} ${x},${y(arriving)} Z`,
          ];
    }),
  };
};
