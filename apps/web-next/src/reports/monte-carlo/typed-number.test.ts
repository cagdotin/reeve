import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { shownNumber, typedNumber } from "./typed-number.ts";

const percent = { value: 0.05, scale: 100, min: 0, max: 75 };

describe("a typed number", () => {
  it.prop(
    "typed as it is shown changes nothing",
    [Schema.Finite.check(Schema.isBetween({ minimum: -1, maximum: 1 }))],
    ([value]) => {
      const rule = { ...percent, value };

      assert.strictEqual(typedNumber(shownNumber(rule), rule), value);
    },
  );

  it("reads percents, within the limits", () => {
    assert.strictEqual(shownNumber(percent), "5");
    assert.strictEqual(typedNumber(" 7.5 ", percent), 0.075);
    assert.strictEqual(typedNumber("90", percent), 0.75);
    assert.strictEqual(typedNumber("-3", percent), 0);
  });

  it("keeps the value for what is no number, and clears only what may be empty", () => {
    assert.strictEqual(typedNumber("five", percent), 0.05);
    assert.strictEqual(typedNumber("", percent), 0.05);
    assert.isNull(typedNumber("", { ...percent, nullable: true }));
  });

  it("rounds an age", () => {
    assert.strictEqual(typedNumber("64.6", { value: 60, whole: true }), 65);
  });
});
