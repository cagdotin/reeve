import { assert, describe, it } from "@effect/vitest";
import { Result } from "effect";
import { MarkdownParser } from "effect/ui/html";
import { bodyOf, headingId, headingText, isLoose } from "./headings.ts";

const parse = (source: string) => Result.getOrThrow(MarkdownParser.parseMarkdown(source));

const tagsOf = (source: string) => bodyOf(parse(source)).blocks.map(({ _tag }) => _tag);

describe("a document's headings", () => {
  it("gives a heading the address GitHub gives it, code and links included", () => {
    const [heading] = parse("## `lib/nav.ts` is *the* [registry](x.md), once").blocks;

    if (heading === undefined || !("level" in heading)) {
      assert.fail("Expected a heading");
    }

    assert.strictEqual(headingText(heading.content), "lib/nav.ts is the registry, once");
    assert.strictEqual(headingId(headingText(heading.content)), "libnavts-is-the-registry-once");
  });

  it("leaves the title to the page and keeps every other block", () => {
    assert.deepStrictEqual(tagsOf("# Title\n\ntext\n\n## Part\n\n---"), [
      "Paragraph",
      "Heading",
      "ThematicBreak",
    ]);
  });
});

describe("a list item", () => {
  it("is loose only when it holds several paragraphs", () => {
    const [list] = parse("- one\n  - nested\n- two\n\n  more").blocks;

    if (list === undefined || !("items" in list)) {
      assert.fail("Expected a list");
    }

    assert.deepStrictEqual(list.items.map(isLoose), [false, true]);
  });
});
