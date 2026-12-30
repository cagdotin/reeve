import { px } from "./number.ts";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Curve = "monotone" | "linear";

export const runs = (points: readonly (Point | null)[]): readonly (readonly Point[])[] => {
  const all: Point[][] = [];
  let open: Point[] | null = null;

  for (const point of points) {
    if (point === null) {
      open = null;
    } else if (open === null) {
      open = [point];
      all.push(open);
    } else {
      open.push(point);
    }
  }

  return all;
};

const slopeBetween = (from: Point, to: Point) => (to.y - from.y) / (to.x - from.x || 1);

const slopeAt = (before: Point, at: Point, after: Point) => {
  const left = at.x - before.x;
  const right = after.x - at.x;
  const into = slopeBetween(before, at);
  const out = slopeBetween(at, after);
  const mean = (into * right + out * left) / (left + right || 1);

  return (
    (Math.sign(into) + Math.sign(out)) *
    Math.min(Math.abs(into), Math.abs(out), 0.5 * Math.abs(mean))
  );
};

export interface Bend {
  readonly start: Point;
  readonly end: Point;
  readonly to: Point;
}

export const bends = (points: readonly Point[]): readonly Bend[] => {
  const inner = points.map((point, index) => {
    const before = points[index - 1];
    const after = points[index + 1];

    return before === undefined || after === undefined ? null : slopeAt(before, point, after);
  });

  return points.slice(1).flatMap((to, index) => {
    const from = points[index];

    if (from === undefined) {
      return [];
    }

    const straight = slopeBetween(from, to);
    const leaving = inner[index] ?? null;
    const arriving = inner[index + 1] ?? null;
    const out = leaving ?? (arriving === null ? straight : (3 * straight - arriving) / 2);
    const into = arriving ?? (leaving === null ? straight : (3 * straight - leaving) / 2);
    const third = (to.x - from.x) / 3;

    return [
      {
        start: { x: from.x + third, y: from.y + third * out },
        end: { x: to.x - third, y: to.y - third * into },
        to,
      },
    ];
  });
};

const at = ({ x, y }: Point) => `${px(x)},${px(y)}`;

const onward = (points: readonly Point[], curve: Curve) =>
  curve === "linear"
    ? points
        .slice(1)
        .map((point) => `L${at(point)}`)
        .join("")
    : bends(points)
        .map(({ start, end, to }) => `C${at(start)} ${at(end)} ${at(to)}`)
        .join("");

const lineThrough = (points: readonly Point[], curve: Curve) => {
  const [first] = points;

  return first === undefined ? "" : `M${at(first)}${onward(points, curve)}`;
};

export const linePath = (points: readonly (Point | null)[], curve: Curve) =>
  runs(points)
    .filter((run) => run.length > 1)
    .map((run) => lineThrough(run, curve))
    .join("");

export interface Edge {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}

export const areaPath = (edges: readonly (Edge | null)[], curve: Curve) => {
  const tops = runs(edges.map((edge) => edge && { x: edge.x, y: edge.top }));
  const bottoms = runs(edges.map((edge) => edge && { x: edge.x, y: edge.bottom }));

  return tops
    .map((run, index) => {
      const back = (bottoms[index] ?? []).toReversed();

      return run.length > 1
        ? `${lineThrough(run, curve)}${lineThrough(back, curve).replace("M", "L")}Z`
        : "";
    })
    .join("");
};

const PER_PIXEL = 4;

export const drawnIndices = (
  points: readonly (Point | null)[],
  width: number,
): readonly number[] => {
  const every = points.map((_, index) => index);

  if (points.length <= width * PER_PIXEL) {
    return every;
  }

  const columns = Map.groupBy(every, (index) => Math.floor(points[index]?.x ?? -1 - index));

  const kept = [...columns.values()].flatMap((column) => {
    const byHeight = column.toSorted((a, b) => (points[a]?.y ?? 0) - (points[b]?.y ?? 0));

    return [column[0], byHeight[0], byHeight.at(-1), column.at(-1)];
  });

  return [...new Set(kept)].filter((index) => index !== undefined).toSorted((a, b) => a - b);
};
