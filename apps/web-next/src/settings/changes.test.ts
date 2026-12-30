import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { book } from "#testing/fixtures";
import { changeOf, NUMBER_FORMATS, readTyped, WEEKDAYS } from "./changes.ts";

const { settings } = book;

describe("a setting that is typed", () => {
  it("saves a trimmed name, and keeps an empty or unchanged one to itself", () => {
    assert.deepStrictEqual(readTyped("name", " Home ", settings), {
      kind: "save",
      change: { name: "Home" },
    });
    assert.strictEqual(readTyped("name", "  ", settings).kind, "keep");
    assert.strictEqual(readTyped("name", settings.name, settings).kind, "keep");
  });

  it("saves a currency in capitals", () => {
    assert.deepStrictEqual(readTyped("currency", " eur", settings), {
      kind: "save",
      change: { currency: "EUR" },
    });
  });

  it.prop(
    "saves only a whole nesting depth of at least 1, and puts back anything else",
    [Schema.Finite],
    ([depth]) => {
      const typed = readTyped("categoryDepth", String(depth), settings);

      if (!Number.isInteger(depth) || depth < 1) {
        assert.strictEqual(typed.kind, "reset");
      } else if (depth !== settings.categoryDepth) {
        assert.deepStrictEqual(typed, { kind: "save", change: { categoryDepth: depth } });
      }
    },
  );
});

describe("a setting that is picked", () => {
  it("shows each number format as it writes a number", () => {
    assert.deepStrictEqual(
      NUMBER_FORMATS.map(({ label }) => label),
      ["1,234,567.89", "1.234.567,89", "1\u00A0234\u00A0567,89", "1’234’567.89", "12,34,567.89"],
    );
  });

  it("counts the week's days from Sunday, and changes nothing for a value not offered", () => {
    assert.deepStrictEqual(changeOf(WEEKDAYS, "1"), { firstDayOfWeek: 1 });
    assert.deepStrictEqual(changeOf(WEEKDAYS, "7"), {});
  });
});
