import { assert, describe, it } from "@effect/vitest";
import * as fc from "fast-check";
import { splitMatches } from "#islands/highlight";

describe("highlighting a search", () => {
  it("keeps the text whole and marks only what was searched for", () => {
    const text = fc.string({ unit: fc.constantFrom("a", "B", ".", "(", " ", "$") });

    fc.assert(
      fc.property(text, text, (whole, query) => {
        const parts = splitMatches(whole, query);

        assert.strictEqual(parts.map(({ part }) => part).join(""), whole);

        for (const { match, part } of parts) {
          assert.strictEqual(match, match && part.toLowerCase() === query.trim().toLowerCase());
        }
      }),
    );
  });

  it("finds a word whatever its case", () => {
    assert.deepStrictEqual(splitMatches("Cash flow", "cash"), [
      { part: "", match: false },
      { part: "Cash", match: true },
      { part: " flow", match: false },
    ]);
  });
});
