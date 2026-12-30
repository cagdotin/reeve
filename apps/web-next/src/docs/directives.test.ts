import { describe, expect, it } from "@effect/vitest";
import { asDirectives } from "./directives.ts";

describe("asDirectives", () => {
  it("turns a block on its own line into a directive", () => {
    expect(asDirectives("## Logo\n\n<LogoCards />\n\ntext")).toBe("## Logo\n\n::LogoCards\n\ntext");
  });

  it("leaves tags inside a line and closed over content alone", () => {
    const source = "Use `<LogoCards />` or\n<b>bold</b>";

    expect(asDirectives(source)).toBe(source);
  });
});
