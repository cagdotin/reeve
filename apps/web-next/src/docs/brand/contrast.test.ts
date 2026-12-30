import { assert, describe, it } from "@effect/vitest";
import { contrast, hslOf, rgbOf, wcagLevel } from "./contrast.ts";

describe("a color's figures", () => {
  it("measures contrast the same both ways, from 1 to 21", () => {
    assert.closeTo(contrast("#000000", "#FFFFFF"), 21, 0.001);
    assert.closeTo(contrast("#16634A", "#16634A"), 1, 0.001);
    assert.strictEqual(contrast("#0B3A2E", "#F6F4EB"), contrast("#F6F4EB", "#0B3A2E"));
  });

  it("names the WCAG level a ratio reaches", () => {
    assert.deepStrictEqual([7, 4.5, 3, 2.9].map(wcagLevel), [
      "AAA",
      "AA",
      "Large text",
      "Shapes only",
    ]);
  });

  it("writes a color as RGB and HSL", () => {
    assert.strictEqual(rgbOf("#0B3A2E"), "11 58 46");
    assert.strictEqual(hslOf("#0B3A2E"), "165 68% 14%");
    assert.strictEqual(hslOf("#808080"), "0 0% 50%");
  });
});
