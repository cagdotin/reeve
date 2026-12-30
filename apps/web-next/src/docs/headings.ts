import { Match, Predicate } from "effect";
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

const isHeading = Predicate.isTagged("Heading");

const isParagraph = Predicate.isTagged("Paragraph");

const isTitle = (block: Markdown.Block) =>
  isHeading(block) && "level" in block && block.level === 1;

export const bodyOf = ({ blocks }: Markdown.Document): Markdown.Document => ({
  blocks: blocks.filter((block) => !isTitle(block)),
});

export const isLoose = ({ blocks }: Markdown.ListItem) => blocks.filter(isParagraph).length > 1;
