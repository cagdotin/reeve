import { describe, expect, it } from "@effect/vitest";
import * as fc from "fast-check";
import { bestPairs } from "../src/imports/best-pairs.ts";
import type { Pair } from "../src/imports/best-pairs.ts";

type Edge = Pair<number, string>;

const edges = fc
  .uniqueArray(
    fc.record({
      row: fc.integer({ min: 0, max: 3 }),
      candidate: fc.constantFrom("a", "b", "c", "d"),
      rank: fc.integer({ min: 0, max: 2 }),
      tie: fc.boolean(),
    }),
    { selector: ({ candidate, row }) => `${row}${candidate}`, maxLength: 12 },
  )
  .map((drawn) =>
    drawn.map(({ candidate, rank, row, tie }) => ({
      row,
      candidate,
      marks: [rank === 0, rank === 1, rank === 2, tie],
    })),
  );

const countsOf = (chosen: readonly Edge[]) =>
  [0, 1, 2, 3].map((place) => chosen.filter(({ marks }) => marks[place] === true).length).join(".");

const pairings = ([edge, ...rest]: readonly Edge[]): readonly (readonly Edge[])[] =>
  edge === undefined
    ? [[]]
    : [
        ...pairings(rest),
        ...pairings(
          rest.filter(({ candidate, row }) => row !== edge.row && candidate !== edge.candidate),
        ).map((others) => [edge, ...others]),
      ];

describe("bestPairs", () => {
  it("gives the first mark to as many pairs as any pairing can, then the next", () => {
    fc.assert(
      fc.property(edges, (drawn) => {
        const chosen = bestPairs(drawn);
        expect(new Set(chosen.values()).size, "one row per candidate").toBe(chosen.size);
        const pairs = drawn.filter(({ candidate, row }) => chosen.get(row) === candidate);
        const best = pairings(drawn).map(countsOf).toSorted().at(-1);
        expect(countsOf(pairs)).toBe(best);
      }),
      { numRuns: 500, seed: 20_261_231 },
    );
  });
});
