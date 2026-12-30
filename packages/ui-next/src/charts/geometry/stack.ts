export type Values = readonly (number | null)[];

export type Span = readonly [from: number, to: number];

export const stackedBySign = (rows: readonly Values[]): readonly (readonly Span[])[] => {
  const above: number[] = [];
  const below: number[] = [];

  return rows.map((values) =>
    values.map((value, index): Span => {
      const side = (value ?? 0) < 0 ? below : above;
      const from = side[index] ?? 0;
      const to = from + (value ?? 0);
      side[index] = to;

      return [from, to];
    }),
  );
};

export const stackedInOrder = (rows: readonly Values[]): readonly (readonly Span[])[] => {
  const tops: number[] = [];

  return rows.map((values) =>
    values.map((value, index): Span => {
      const from = tops[index] ?? 0;
      const to = from + (value ?? 0);
      tops[index] = to;

      return [from, to];
    }),
  );
};
