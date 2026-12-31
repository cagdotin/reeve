import { describe, expect, it } from "@effect/vitest";
import {
  among,
  byName,
  facetGroups,
  flags,
  named,
  mentions,
  passesFacets,
  sortRows,
} from "./rows.ts";

interface Pet {
  readonly name: string;
  readonly age: number | null;
  readonly kinds: readonly string[];
}

const pets: readonly Pet[] = [
  { name: "b", age: 2, kinds: ["dog"] },
  { name: "A", age: 2, kinds: ["dog", "old"] },
  { name: "c", age: null, kinds: [] },
  { name: "d", age: 10, kinds: ["cat"] },
];

const facets = [
  flags<Pet>("age", "Age", [
    { value: "known", label: "Known", holds: ({ age }) => age !== null },
    { value: "ancient", label: "Ancient", holds: ({ age }) => (age ?? 0) > 99 },
  ]),
  named<Pet>("kind", "Kind", ({ kinds }) => kinds.map((value) => ({ value, label: value }))),
  among<Pet>("listed", "Listed", [{ value: "dog", label: "Dog", depth: 1 }], ({ kinds }) => kinds),
];

const sorted = (descending: boolean) =>
  sortRows(pets, { key: "age", descending }, { age: ({ age }) => age }, byName).map(
    ({ name }) => name,
  );

const kept = (filters: Readonly<Record<string, readonly string[]>>) =>
  pets.flatMap((pet) => (passesFacets(facets, pet, filters) ? [pet.name] : []));

describe("the rows of a list", () => {
  it("sort by a column either way, with nothing last and ties by name", () => {
    expect(sorted(false)).toEqual(["A", "b", "d", "c"]);
    expect(sorted(true)).toEqual(["d", "A", "b", "c"]);
  });

  it("are found by any of their texts, whatever the case, and all of them by none", () => {
    expect(mentions(["Corner Bakery", null], "  bake ")).toBe(true);
    expect(mentions([null], "bake")).toBe(false);
    expect(mentions([null], " ")).toBe(true);
  });

  it("offer only the filters some row holds, counted", () => {
    expect(facetGroups(facets, pets)).toEqual([
      { id: "age", label: "Age", options: [{ value: "known", label: "Known", count: 3 }] },
      {
        id: "kind",
        label: "Kind",
        options: [
          { value: "cat", label: "cat", count: 1 },
          { value: "dog", label: "dog", count: 2 },
          { value: "old", label: "old", count: 1 },
        ],
      },
      {
        id: "listed",
        label: "Listed",
        options: [{ value: "dog", label: "Dog", depth: 1, count: 2 }],
      },
    ]);
    expect(facetGroups(facets, [])).toEqual([]);
  });

  it("pass any value of a group, and every group", () => {
    expect(kept({ kind: ["cat", "old"] })).toEqual(["A", "d"]);
    expect(kept({ kind: ["cat", "dog"], listed: ["dog"] })).toEqual(["b", "A"]);
    expect(kept({ kind: [] })).toEqual(["b", "A", "c", "d"]);
    expect(kept({ age: ["gone"] })).toEqual([]);
  });
});
