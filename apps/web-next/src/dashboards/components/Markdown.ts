import type { Html } from "effect/ui/html";
import { blocksOf, keyed, spansOf } from "../markdown.ts";
import type { Block, Span } from "../markdown.ts";

const span = <M>(h: Html.H<M>, { kind, text }: Span, key: string) => {
  if (kind === "code") {
    return h.code.key(key).class("rounded bg-muted px-1 font-mono text-[0.9em]").children(text);
  }

  if (kind === "text") {
    return h.span.key(key).children(text);
  }

  return (kind === "strong" ? h.strong : h.em).key(key).children(text);
};

const inline = <M>(h: Html.H<M>, text: string) =>
  keyed(spansOf(text), ({ kind, text: each }) => `${kind}:${each}`).map(({ key, value }) =>
    span(h, value, key),
  );

const block = <M>(h: Html.H<M>, shown: Block, key: string) => {
  if (shown.kind === "heading") {
    return h.div
      .key(key)
      .class("contents")
      .children(
        h.p
          .class(shown.large ? "text-base font-semibold" : "text-sm font-semibold")
          .children(inline(h, shown.title)),
        shown.rest === "" ? null : h.p.children(inline(h, shown.rest)),
      );
  }

  if (shown.kind === "paragraph") {
    return h.p.key(key).children(inline(h, shown.text));
  }

  const items = keyed(shown.items, (item) => item).map((item) =>
    h.li.key(item.key).children(inline(h, item.value)),
  );

  return shown.ordered
    ? h.ol.key(key).class("list-decimal ps-5").children(items)
    : h.ul.key(key).class("list-disc ps-5").children(items);
};

export const Markdown = <M>(
  h: Html.H<M>,
  source: string,
  align: "left" | "right" | "center" = "left",
) =>
  h.div
    .class("grid gap-2 text-[13px] leading-relaxed")
    .style({ textAlign: align })
    .children(
      keyed(blocksOf(source), (each) => JSON.stringify(each)).map(({ key, value }) =>
        block(h, value, key),
      ),
    );
