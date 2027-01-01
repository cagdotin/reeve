import { Match, Option } from "effect";
import type { View } from "effect/ui";
import type { Html, Markdown } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { ScrollArea } from "@reeve/ui/scroll-area";
import { surfaceClass } from "@reeve/ui/surface";
import { resolveDocLink } from "../doc-paths.ts";
import { headingId, headingText, isLoose } from "../headings.ts";
import type { DocNeeds } from "./doc-needs.ts";
import { MermaidDiagram } from "./MermaidDiagram.ts";

type Inlines<M> = Markdown.InlineContent<M, DocNeeds>;

type DocContent<M> = View.Content<M, DocNeeds>;

type Blocks<M> = readonly DocContent<M>[];

export const LINK =
  "font-medium text-(--ink) underline decoration-(--ink)/30 underline-offset-2 hover:decoration-(--ink)";

const ALIGN = { None: undefined, Left: "left", Center: "center", Right: "right" } as const;

const HEADINGS = {
  2: "mt-12 mb-3 scroll-mt-14 text-xl font-semibold tracking-tight text-balance",
  3: "mt-8 mb-2 scroll-mt-14 text-base font-semibold",
  4: "mt-6 mb-1.5 scroll-mt-14 text-md font-semibold",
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
  ScrollArea(h, { class: surfaceClass("inset", "my-5 h-auto bg-band") }).children(
    h.pre.class("w-max min-w-full px-4 py-3 font-mono text-xs leading-relaxed").children(value),
  );

export const docViews = <M>(file: string) => ({
  Heading: (h: Html.H<M>, { content: inline, level }: Markdown.Heading, content: Inlines<M>) => {
    const id = headingId(headingText(inline));

    if (level === 2) {
      return h.h2.id(id).class(HEADINGS[2]).children(content);
    }

    return level === 3
      ? h.h3.id(id).class(HEADINGS[3]).children(content)
      : h.h4.id(id).class(HEADINGS[4]).children(content);
  },
  Paragraph: (h: Html.H<M>, _paragraph: Markdown.Paragraph, content: Inlines<M>) =>
    h.p.class("my-4").children(content),
  List: (h: Html.H<M>, { isOrdered, startNumber }: Markdown.List, items: Blocks<M>) =>
    isOrdered
      ? h.ol
          .class("my-4 list-decimal space-y-2 ps-5 marker:text-muted-foreground")
          .attr("start", startNumber.pipe(Option.map(String), Option.getOrUndefined))
          .children(items)
      : h.ul.class("my-4 list-disc space-y-2 ps-5 marker:text-muted-foreground").children(items),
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
    h.img.class("my-4 h-auto max-h-48 max-w-full").attrs({ src: url, alt, loading: "lazy" }),
  InlineCode: (h: Html.H<M>, { value }: Markdown.InlineCode) =>
    h.code
      .class("rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] break-words")
      .children(value),
  CodeBlock: (h: Html.H<M>, { language, value }: Markdown.CodeBlock, occurrence: number) =>
    Option.contains(language, "mermaid")
      ? MermaidDiagram(h, { key: `diagram-${occurrence}`, props: { chart: value } })
      : codeOf(h, value),
  Table: (h: Html.H<M>, _table: Markdown.Table, headerRow: DocContent<M>, bodyRows: Blocks<M>) =>
    ScrollArea(h, { class: surfaceClass("inset", "my-5 h-auto") }).children(
      h.table
        .class("w-full min-w-full text-sm max-md:w-xl")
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
          .class("px-3.5 py-2.5 text-start font-medium")
          .style({ textAlign: ALIGN[alignment] })
          .children(content)
      : h.td
          .class("px-3.5 py-2.5 align-top")
          .style({ textAlign: ALIGN[alignment] })
          .children(content),
});
