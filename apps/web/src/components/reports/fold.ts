import { MAX_SERIES } from "./chart-theme";

export interface Series {
  readonly id: string;
  readonly name: string;
  readonly members: readonly string[];
}

export const OTHER = "__other__";

export const foldSeries = (
  items: readonly { readonly id: string; readonly name: string; readonly size: number }[],
  max = MAX_SERIES,
): readonly Series[] => {
  if (items.length <= max) {
    return items.map((item) => ({ id: item.id, name: item.name, members: [item.id] }));
  }

  const kept = new Set(
    items
      .toSorted((a, b) => b.size - a.size)
      .slice(0, max - 1)
      .map((item) => item.id),
  );

  return [
    ...items
      .filter((item) => kept.has(item.id))
      .map((item) => ({ id: item.id, name: item.name, members: [item.id] })),
    {
      id: OTHER,
      name: "Other",
      members: items.filter((item) => !kept.has(item.id)).map((item) => item.id),
    },
  ];
};
