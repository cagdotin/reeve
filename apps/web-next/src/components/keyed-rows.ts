export interface Keyed<A> {
  readonly id: number;
  readonly value: A;
}

export const keyed = <A>(values: readonly A[]): readonly Keyed<A>[] =>
  values.map((value, index) => ({ id: index + 1, value }));

export const added = <A>(rows: readonly Keyed<A>[], value: A): readonly Keyed<A>[] => [
  ...rows,
  { id: Math.max(0, ...rows.map(({ id }) => id)) + 1, value },
];

export const changed = <A>(rows: readonly Keyed<A>[], id: number, value: A): readonly Keyed<A>[] =>
  rows.map((row) => (row.id === id ? { id, value } : row));

export const without = <A>(rows: readonly Keyed<A>[], id: number): readonly Keyed<A>[] =>
  rows.filter((row) => row.id !== id);
