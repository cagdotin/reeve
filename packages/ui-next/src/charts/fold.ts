import { MAX_SERIES } from "./theme.ts";

export interface FoldedSeries {
  readonly id: string;
  readonly name: string;
  readonly members: readonly string[];
}

export interface SizedSeries {
  readonly id: string;
  readonly name: string;
  readonly size: number;
}

export const OTHER = "__other__";

const alone = ({ id, name }: SizedSeries): FoldedSeries => ({ id, name, members: [id] });

export const foldSeries = (
  items: readonly SizedSeries[],
  most = MAX_SERIES,
): readonly FoldedSeries[] => {
  if (items.length <= most) {
    return items.map(alone);
  }

  const kept = new Set(
    items
      .toSorted((a, b) => b.size - a.size)
      .slice(0, most - 1)
      .map((item) => item.id),
  );

  return [
    ...items.flatMap((item) => (kept.has(item.id) ? [alone(item)] : [])),
    {
      id: OTHER,
      name: "Other",
      members: items.flatMap((item) => (kept.has(item.id) ? [] : [item.id])),
    },
  ];
};
