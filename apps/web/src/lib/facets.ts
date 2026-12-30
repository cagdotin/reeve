export interface FacetOption {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
  readonly depth?: number;
  readonly hint?: string;
}

export interface FacetGroup {
  readonly id: string;
  readonly label: string;
  readonly options: readonly FacetOption[];
}

export type FacetValue = Readonly<Record<string, readonly string[]>>;

export const facetCount = (value: FacetValue) =>
  Object.values(value).reduce((sum, chosen) => sum + chosen.length, 0);

export const chosen = (value: FacetValue, group: string) => {
  const values = value[group];

  return values === undefined || values.length === 0 ? undefined : values;
};

export const sameFilters = (a: FacetValue, b: FacetValue) => {
  const sorted = (value: FacetValue) =>
    JSON.stringify(
      Object.entries(value)
        .filter(([, values]) => values.length > 0)
        .map(([key, values]) => [key, values.toSorted()])
        .toSorted(([x], [y]) => String(x).localeCompare(String(y))),
    );

  return sorted(a) === sorted(b);
};
