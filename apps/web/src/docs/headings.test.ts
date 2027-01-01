import { assert, describe, it } from "@effect/vitest";
import { Result } from "effect";
import { MarkdownParser } from "effect/ui/html";
import type { Markdown } from "effect/ui/html";
import { headingId, headingText, isLoose, partsOf, sectionsOf } from "./headings.ts";

const parse = (source: string) => Result.getOrThrow(MarkdownParser.parseMarkdown(source));

const tagsOf = ({ blocks }: Markdown.Document) => blocks.map(({ _tag }) => _tag);

describe("a document's headings", () => {
  it("gives a heading the address GitHub gives it, code and links included", () => {
    const [heading] = parse("## `lib/nav.ts` is *the* [registry](x.md), once").blocks;
    if (heading === undefined || !("level" in heading)) {
      assert.fail("Expected a heading");
    }
    assert.strictEqual(headingText(heading.content), "lib/nav.ts is the registry, once");
    assert.strictEqual(headingId(headingText(heading.content)), "libnavts-is-the-registry-once");
  });

  it("leaves the title to the page and takes the first paragraph as the lede", () => {
    const { body, lede } = partsOf(parse("# Title\n\nlede\n\ntext\n\n## Part\n\n---"));
    assert.deepStrictEqual(tagsOf(lede), ["Paragraph"]);
    assert.deepStrictEqual(tagsOf(body), ["Paragraph", "Heading", "ThematicBreak"]);
  });

  it("has no lede when the page opens with something else", () => {
    const { body, lede } = partsOf(parse("# Title\n\n- one\n\ntext"));
    assert.deepStrictEqual(tagsOf(lede), []);
    assert.deepStrictEqual(tagsOf(body), ["List", "Paragraph"]);
  });

  it("lists its sections, and not what lies under them", () => {
    assert.deepStrictEqual(sectionsOf(parse("# Title\n\n## First part\n\n### Inner\n\n## Next")), [
      { id: "first-part", text: "First part" },
      { id: "next", text: "Next" },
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
