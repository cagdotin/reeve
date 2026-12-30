import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { blocksOf, keyed, spansOf } from "./markdown.ts";

describe("spansOf", () => {
  it("reads bold, emphasis and code, and leaves lone marks as text", () => {
    expect(spansOf("a **b** *c* `d` 2 * 3")).toEqual([
      { kind: "text", text: "a " },
      { kind: "strong", text: "b" },
      { kind: "text", text: " " },
      { kind: "em", text: "c" },
      { kind: "text", text: " " },
      { kind: "code", text: "d" },
      { kind: "text", text: " 2 * 3" },
    ]);
  });

  it.prop("loses nothing of a text without marks", [Schema.String], ([raw]) => {
    const text = raw.replaceAll(/[*`]/gu, "");

    expect(
      spansOf(text)
        .map((span) => span.text)
        .join(""),
    ).toBe(text);
  });
});

describe("blocksOf", () => {
  it("reads the new widget's text", () => {
    expect(
      blocksOf("### Text Widget\n\nEdit this widget to change the **markdown** content."),
    ).toEqual([
      { kind: "heading", large: false, title: "Text Widget", rest: "" },
      { kind: "paragraph", text: "Edit this widget to change the **markdown** content." },
    ]);
  });

  it("reads lists, numbered or not, and a line under a heading", () => {
    expect(blocksOf("- a\n- b\n\n1. c\n2. d\n\n# E\nf\ng")).toEqual([
      { kind: "list", ordered: false, items: ["a", "b"] },
      { kind: "list", ordered: true, items: ["c", "d"] },
      { kind: "heading", large: true, title: "E", rest: "f g" },
    ]);
  });
});

describe("keyed", () => {
  it.prop(
    "gives every value its own key, repeats included",
    [Schema.Array(Schema.String)],
    ([texts]) => {
      const keys = keyed(texts, (text) => text).map(({ key }) => key);

      expect(new Set(keys).size).toBe(texts.length);
    },
  );
});
