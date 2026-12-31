import { Predicate } from "effect";
import { chosen } from "./facet-values.ts";
import type { FacetGroup, FacetOption, FacetValue } from "./facet-values.ts";
import type { Sort } from "./insights.ts";

type Cell = string | number | null;

export const compareText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

export const byName = (a: { readonly name: string }, b: { readonly name: string }) =>
  compareText(a.name, b.name);

const compareCells = (a: string | number, b: string | number) =>
  Predicate.isNumber(a) && Predicate.isNumber(b) ? a - b : compareText(String(a), String(b));

export const sortRows = <Row, Key extends string>(
  rows: readonly Row[],
  { descending, key }: Sort<Key>,
  cells: Readonly<Record<Key, (row: Row) => Cell>>,
  tie: (a: Row, b: Row) => number,
): readonly Row[] =>
  rows.toSorted((a, b) => {
    const [left, right] = [cells[key](a), cells[key](b)];
    if (left === null || right === null) {
      return Number(left === null) - Number(right === null) || tie(a, b);
    }
    return (descending ? -1 : 1) * compareCells(left, right) || tie(a, b);
  });

export const mentions = (texts: readonly (string | null)[], query: string) => {
  const wanted = query.trim().toLowerCase();
  return wanted === "" || texts.some((text) => text?.toLowerCase().includes(wanted) === true);
};

export interface Facet<Row> extends Pick<FacetGroup, "id" | "label"> {
  readonly options: (rows: readonly Row[]) => readonly FacetOption[];
  readonly holds: (row: Row, value: string) => boolean;
}

interface Flag<Row> {
  readonly value: string;
  readonly label: string;
  readonly holds: (row: Row) => boolean;
}

const held = (options: readonly FacetOption[]) => options.filter(({ count }) => count !== 0);

export const flags = <Row>(id: string, label: string, each: readonly Flag<Row>[]): Facet<Row> => ({
  id,
  label,
  options: (rows) =>
    held(
      each.map(({ holds, label: name, value }) => ({
        value,
        label: name,
        count: rows.filter(holds).length,
      })),
    ),
  holds: (row, value) => each.some((flag) => flag.value === value && flag.holds(row)),
});

export const among = <Row>(
  id: string,
  label: string,
  known: readonly FacetOption[],
  valuesOf: (row: Row) => readonly string[],
): Facet<Row> => ({
  id,
  label,
  options: (rows) => {
    const each = rows.map((row) => new Set(valuesOf(row)));
    const countOf = (value: string) => each.filter((values) => values.has(value)).length;
    return held(known.map((option) => ({ ...option, count: countOf(option.value) })));
  },
  holds: (row, value) => valuesOf(row).includes(value),
});

export const named = <Row>(
  id: string,
  label: string,
  optionsOf: (row: Row) => readonly FacetOption[],
): Facet<Row> => {
  const valuesOf = (row: Row) => optionsOf(row).map(({ value }) => value);
  return {
    ...among(id, label, [], valuesOf),
    options: (rows) => {
      const each = new Map(rows.flatMap(optionsOf).map((option) => [option.value, option]));
      const known = [...each.values()].toSorted((a, b) => a.label.localeCompare(b.label));
      return among(id, label, known, valuesOf).options(rows);
    },
  };
};

export const facetGroups = <Row>(
  facets: readonly Facet<Row>[],
  rows: readonly Row[],
): readonly FacetGroup[] =>
  facets.flatMap(({ id, label, options: optionsOf }) => {
    const options = optionsOf(rows);
    return options.length === 0 ? [] : [{ id, label, options }];
  });

export const passesFacets = <Row>(
  facets: readonly Facet<Row>[],
  row: Row,
  filters: FacetValue,
): boolean =>
  facets.every(({ holds, id }) => chosen(filters, id)?.some((value) => holds(row, value)) ?? true);
