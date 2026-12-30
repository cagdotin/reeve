import { assert, describe, it } from "@effect/vitest";
import { blocksOf } from "#steward/prose";

describe("a reply's text", () => {
  it("gathers numbered lines into one list between paragraphs", () => {
    assert.deepStrictEqual(blocksOf("Done:\n\n1. Bills\n2. Fun\n\nNothing left."), [
      { kind: "paragraph", text: "Done:" },
      { kind: "list", items: ["Bills", "Fun"] },
      { kind: "paragraph", text: "Nothing left." },
    ]);
  });
});
