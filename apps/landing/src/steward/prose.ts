import type { Html } from "effect/ui/html";

export type Block =
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "list"; readonly items: readonly string[] };

const NUMBERED = /^\d+\. /u;

export const blocksOf = (text: string): readonly Block[] => {
  const blocks: Block[] = [];

  for (const line of text.split("\n")) {
    const last = blocks.at(-1);

    if (NUMBERED.test(line)) {
      const items = last?.kind === "list" ? last.items : [];

      if (last?.kind === "list") {
        blocks.pop();
      }

      blocks.push({ kind: "list", items: [...items, line.replace(NUMBERED, "")] });
    } else if (line.trim() !== "") {
      blocks.push({ kind: "paragraph", text: line });
    }
  }

  return blocks;
};

const Strong = <M>(h: Html.H<M>, text: string) =>
  text
    .split("**")
    .map((part, index) =>
      index % 2 === 1
        ? h.strong.key(String(index)).class("font-medium text-foreground").children(part)
        : part,
    );

const Caret = <M>(h: Html.H<M>) =>
  h.span
    .class(
      "ms-0.5 inline-block size-2 -translate-y-px animate-dot rounded-full bg-foreground align-middle motion-reduce:hidden",
    )
    .attr("aria-hidden", "true");

export const Prose = <M>(h: Html.H<M>, text: string, writing: boolean) => {
  const blocks = blocksOf(text);
  const caret = writing ? Caret(h) : null;

  return h.div.class("space-y-3 text-foreground/90 text-sm leading-6").children(
    blocks.map((block, index) => {
      const tail = index === blocks.length - 1 ? caret : null;

      return block.kind === "paragraph"
        ? h.p.key(String(index)).children(Strong(h, block.text), tail)
        : h.ol
            .key(String(index))
            .class("list-decimal space-y-1.5 ps-5 marker:text-muted-foreground marker:tabular-nums")
            .children(
              block.items.map((item, at) =>
                h.li
                  .key(String(at))
                  .class("ps-1")
                  .children(Strong(h, item), at === block.items.length - 1 ? tail : null),
              ),
            );
    }),
    blocks.length === 0 ? caret : null,
  );
};
