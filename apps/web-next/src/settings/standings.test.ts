import { assert, describe, it } from "@effect/vitest";
import { book } from "#testing/fixtures";
import { standingOf } from "./standings.ts";

const standing = { book, books: 1, linked: 0, theme: "dark" } as const;

describe("the line under a section's title", () => {
  it("says where the section stands", () => {
    assert.strictEqual(standingOf("general", standing), "My Budget, envelope budget");
    assert.strictEqual(standingOf("appearance", standing), "Night");
  });

  it("counts one and many", () => {
    assert.strictEqual(standingOf("books", standing), "1 book on this computer");
    assert.strictEqual(standingOf("books", { ...standing, books: 2 }), "2 books on this computer");
    assert.strictEqual(standingOf("banks", standing), "No bank linked");
    assert.strictEqual(standingOf("banks", { ...standing, linked: 1 }), "1 linked account");
    assert.strictEqual(standingOf("banks", { ...standing, linked: 3 }), "3 linked accounts");
  });
});
