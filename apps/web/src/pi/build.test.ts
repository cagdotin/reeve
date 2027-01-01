import { assert, describe, it } from "@effect/vitest";
import { THEME_COLORS } from "@reeve/ui/theme";
import type { ThemeColor, ThemeConfig } from "@reeve/ui/theme";
import { toStage } from "../../pi/css-in-stage.ts";
import { changeKit } from "../../pi/kit-in-shadow.ts";
import type * as Seam from "./reeve.d.ts";

const colorForHost = (name: ThemeColor): Seam.ThemeColor => name;

const colorFromHost = (name: Seam.ThemeColor): ThemeColor => name;

const taken = (theme: Seam.ThemeConfig): ThemeConfig => theme;

describe("the build for a host", () => {
  it("asks reeve's box, not the window, how wide it is", () => {
    assert.strictEqual(
      toStage(
        ":root{--a:1}@media (width>=40rem){.x{top:0}}@media not all and (width>=48rem){.y{top:0}}",
      ),
      ".reeve{--a:1}@container reeve (width>=40rem){.x{top:0}}@container reeve not (width>=48rem){.y{top:0}}",
    );
    assert.strictEqual(
      toStage("@media (hover:hover){.x{top:0}}"),
      "@media (hover:hover){.x{top:0}}",
    );
  });

  it("refuses a width query it does not know, and a kit it does not know", () => {
    assert.throws(() => {
      toStage("@media print and (min-width:40rem){.x{top:0}}");
    }, /width/u);
    assert.throws(() => {
      changeKit("Menu.js", "nothing of the kind");
    }, /Menu\.js/u);
    assert.isNull(changeKit("Button.js", "const a = 1"));
  });

  it("names every color the same for a host and for reeve", () => {
    for (const color of THEME_COLORS) {
      assert.strictEqual(colorFromHost(colorForHost(color)), color);
    }
    assert.deepStrictEqual(taken({ radius: "3px" }), { radius: "3px" });
  });
});
