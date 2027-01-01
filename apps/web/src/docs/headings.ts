import { Array as Arr, Match, Predicate } from "effect";
import type { Markdown } from "effect/ui/html";

const textOf = (inline: Markdown.Inline): string =>
  Match.value(inline).pipe(
    Match.tag("Text", "InlineCode", ({ value }) => value),
    Match.tag("HardBreak", "Image", () => ""),
    Match.orElse(({ content }) => headingText(content)),
  );

export const headingText = (content: readonly Markdown.Inline[]): string =>
  content.map(textOf).join("");

export const headingId = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replaceAll(/\s+/gu, "-");

const isHeading = (block: Markdown.Block): block is Markdown.Heading =>
  Predicate.isTagged(block, "Heading");

const isParagraph = Predicate.isTagged("Paragraph");

const isTitle = (block: Markdown.Block) => isHeading(block) && block.level === 1;

interface DocParts {
  readonly lede: Markdown.Document;
  readonly body: Markdown.Document;
}

export const partsOf = ({ blocks }: Markdown.Document): DocParts => {
  const [lede, body] = Arr.splitAt(
    blocks.filter((block) => !isTitle(block)),
    1,
  );
  return lede.every(isParagraph)
    ? { lede: { blocks: lede }, body: { blocks: body } }
    : { lede: { blocks: [] }, body: { blocks: [...lede, ...body] } };
};

interface PageHeading {
  readonly id: string;
  readonly text: string;
}

export const sectionsOf = ({ blocks }: Markdown.Document): readonly PageHeading[] =>
  blocks.flatMap((block) => {
    if (!isHeading(block) || block.level !== 2) {
      return [];
    }
    const text = headingText(block.content);
    return [{ id: headingId(text), text }];
  });

export const isLoose = ({ blocks }: Markdown.ListItem) => blocks.filter(isParagraph).length > 1;
