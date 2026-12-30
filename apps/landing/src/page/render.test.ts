import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { ISLAND_NAMES } from "#islands/names";
import { QUESTIONS } from "#islands/questions";
import { renderPage } from "#page/render";

const all = (html: string, pattern: RegExp) =>
  [...html.matchAll(pattern)].map(({ groups }) => groups?.found ?? "");

describe("the prerendered page", () => {
  it.effect("holds every island and every answer, so it reads without JavaScript", () =>
    Effect.gen(function* whole() {
      const { failures, html, state } = yield* renderPage();

      assert.deepStrictEqual(failures, []);
      assert.sameMembers(Object.keys(state), [...ISLAND_NAMES]);
      assert.sameMembers(all(html, /data-island="(?<found>[^"]+)"/gu), [...ISLAND_NAMES]);
      assert.deepStrictEqual(all(html, /(?<found>data-island="[^"]+"[^>]*><\/div>)/gu), []);

      for (const { id } of QUESTIONS) {
        assert.include(html, `id="faq-${id}"`);
      }

      assert.include(html, "nothing about you is sold");
    }),
  );

  it.effect("has one h1, no skipped heading level, and an id for every link within it", () =>
    Effect.gen(function* outline() {
      const { html } = yield* renderPage();
      const levels = all(html, /<h(?<found>[1-6])[\s>]/gu).map(Number);
      const ids = all(html, /\sid="(?<found>[^"]+)"/gu);

      assert.lengthOf(
        levels.filter((level) => level === 1),
        1,
      );

      for (const [index, level] of levels.entries()) {
        assert.isAtMost(level, (levels[index - 1] ?? 0) + 1);
      }

      assert.strictEqual(new Set(ids).size, ids.length);
      assert.includeMembers(ids, all(html, /href="#(?<found>[^"]+)"/gu));
      assert.deepStrictEqual(all(html, /(?<found><img(?![^>]* alt[=\s])[^>]*>)/gu), []);
    }),
  );
});
