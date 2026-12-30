import { Match, Option } from "effect";
import type { Component, View } from "effect/ui";
import type { Html, Markdown } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { ScrollArea } from "@reeve/ui-next/scroll-area";
import { resolveDocLink } from "../doc-paths.ts";
import { docImage } from "../documents.ts";
import { headingId, headingText, isLoose } from "../headings.ts";
import { MermaidDiagram } from "./MermaidDiagram.ts";

type Needs = Component.Requirements<typeof MermaidDiagram>;

type Inlines<M> = Markdown.InlineContent<M, Needs>;

export type DocContent<M> = View.Content<M, Needs>;

type Blocks<M> = readonly DocContent<M>[];

const LINK =
  "font-medium text-(--ink) underline decoration-(--ink)/30 underline-offset-2 hover:decoration-(--ink)";

const ALIGN = { None: undefined, Left: "left", Center: "center", Right: "right" } as const;

const HEADINGS = {
  2: "mt-9 mb-3 scroll-mt-6 border-b pb-1.5 text-lg font-semibold tracking-tight",
  3: "mt-6 mb-2 scroll-mt-6 text-[15px] font-semibold",
  4: "mt-5 mb-1.5 scroll-mt-6 text-sm font-semibold",
};

const WIDE_HEADINGS = {
  ...HEADINGS,
  2: "mt-20 scroll-mt-6 md:scroll-mt-24 text-3xl font-semibold tracking-tight max-md:mt-14 max-md:text-2xl",
  3: "mt-12 scroll-mt-6 md:scroll-mt-24 text-lg font-semibold",
};

const linkTo = <M>(h: Html.H<M>, file: string, url: string) =>
  Match.value(resolveDocLink(file, url)).pipe(
    Match.discriminatorsExhaustive("kind")({
      external: ({ href }) => h.a.class(LINK).attrs({ href, target: "_blank", rel: "noreferrer" }),
      anchor: ({ hash }) => h.a.class(LINK).attr("href", `#${hash}`),
      doc: ({ hash, to }) =>
        h.a.class(LINK).attr("href", hash === undefined || hash === "" ? to : `${to}#${hash}`),
      outside: () => null,
    }),
  );

const codeOf = <M>(h: Html.H<M>, value: string) =>
  ScrollArea(h, { class: "my-4 h-auto rounded-lg border bg-card" }).children(
    h.pre.class("w-max min-w-full p-3 font-mono text-xs leading-relaxed").children(value),
  );

export const docViews = <M>(file: string, wide: boolean) => {
  const headings = wide ? WIDE_HEADINGS : HEADINGS;

  return {
    Heading: (h: Html.H<M>, { content: inline, level }: Markdown.Heading, content: Inlines<M>) => {
      const id = headingId(headingText(inline));

      if (level === 2) {
        return h.h2.id(id).class(headings[2]).children(content);
      }

      return level === 3
        ? h.h3.id(id).class(headings[3]).children(content)
        : h.h4.id(id).class(headings[4]).children(content);
    },
    Paragraph: (h: Html.H<M>, _paragraph: Markdown.Paragraph, content: Inlines<M>) =>
      h.p
        .class(wide ? "mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground" : "my-3")
        .children(content),
    List: (h: Html.H<M>, { isOrdered, startNumber }: Markdown.List, items: Blocks<M>) =>
      isOrdered
        ? h.ol
            .class("my-3 list-decimal space-y-1.5 ps-5")
            .attr("start", startNumber.pipe(Option.map(String), Option.getOrUndefined))
            .children(items)
        : h.ul.class("my-3 list-disc space-y-1.5 ps-5").children(items),
    ListItem: (h: Html.H<M>, item: Markdown.ListItem, blocks: Blocks<M>) =>
      h.li.class(cn("ps-1", isLoose(item) ? "[&>p]:my-1.5" : "[&>p]:contents")).children(blocks),
    Strong: (h: Html.H<M>, _strong: Markdown.Strong, content: Inlines<M>) =>
      h.strong.class("font-semibold").children(content),
    Blockquote: (h: Html.H<M>, _blockquote: Markdown.Blockquote, blocks: Blocks<M>) =>
      h.blockquote
        .class("my-4 border-s-2 border-(--ink)/50 ps-4 text-muted-foreground")
        .children(blocks),
    ThematicBreak: (h: Html.H<M>) => h.hr.class("my-8"),
    Link: (h: Html.H<M>, { url }: Markdown.Link, content: Inlines<M>) =>
      linkTo(h, file, url)?.children(content) ?? h.span.children(content),
    Image: (h: Html.H<M>, { alt, url }: Markdown.Image) =>
      h.img
        .class("my-4 h-auto max-h-48 max-w-full")
        .attrs({ src: docImage(file, url) ?? url, alt, loading: "lazy" }),
    InlineCode: (h: Html.H<M>, { value }: Markdown.InlineCode) =>
      h.code
        .class("rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] break-words")
        .children(value),
    CodeBlock: (h: Html.H<M>, { language, value }: Markdown.CodeBlock, occurrence: number) =>
      Option.contains(language, "mermaid")
        ? MermaidDiagram(h, { key: `diagram-${occurrence}`, props: { chart: value } })
        : codeOf(h, value),
    Table: (h: Html.H<M>, _table: Markdown.Table, headerRow: DocContent<M>, bodyRows: Blocks<M>) =>
      ScrollArea(h, { class: "my-4 h-auto rounded-lg border" }).children(
        h.table
          .class("w-full min-w-full text-[13px] max-md:w-xl")
          .children(h.thead.class("bg-band").children(headerRow), h.tbody.children(bodyRows)),
      ),
    TableRow: (h: Html.H<M>, _row: Markdown.TableRow, cells: Blocks<M>) =>
      h.tr.class("border-b last:border-b-0").children(cells),
    TableCell: (
      h: Html.H<M>,
      _cell: Markdown.TableCell,
      content: Inlines<M>,
      alignment: Markdown.Alignment,
      isHeader: boolean,
    ) =>
      isHeader
        ? h.th
            .class("px-3 py-2 text-start font-medium")
            .style({ textAlign: ALIGN[alignment] })
            .children(content)
        : h.td
            .class("px-3 py-2 align-top")
            .style({ textAlign: ALIGN[alignment] })
            .children(content),
  };
};
