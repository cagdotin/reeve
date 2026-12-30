import { Layer, Schema } from "effect";
import { Component } from "effect/ui";
import { Html, Markdown } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Empty } from "@reeve/ui-next/empty";
import { CopyText } from "#components/services/CopyText";
import { AppRoute } from "#routes";
import { Page } from "#shell/components/Page";
import { Screen } from "#shell/components/Screen";
import { SectionTitle } from "#shell/components/SectionTitle";
import { SidebarLayer } from "#shell/components/SidebarLayer";
import { pathOf } from "#shell/place";
import { DOC_GROUPS, docLabel, DOCS } from "../doc-list.ts";
import type { DocEntry } from "../doc-list.ts";
import { documentOf } from "../documents.ts";
import { headingId } from "../headings.ts";
import { DrawDiagram } from "../queries/DrawDiagram.ts";
import { FollowHash } from "../services/FollowHash.ts";
import { DocArticle } from "./DocArticle.ts";
import { PhoneContents } from "./PhoneContents.ts";

const MISSING = "No such document";

const DocsPageDefinition = Html.component({
  name: "DocsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Docs"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { screen: Screen },
});

const shownDocument = DocsPageDefinition.fragment((h, { file, title }: DocEntry) => {
  const wide = file.endsWith(".mdx");
  const document = documentOf(file);

  return h.div
    .key(file)
    .class("flex min-w-0 flex-col")
    .onMount(FollowHash())
    .children(
      SectionTitle(h, {
        title: h.span.id(headingId(title)).class("block scroll-mt-6").children(title),
        subtitle: file,
      }),
      h.div
        .class(
          cn(
            "px-(--page-gutter) pt-5 pb-9",
            wide ? "max-w-[calc(64rem+4rem)]" : "max-w-[calc(48rem+4rem)]",
          ),
        )
        .children(
          DocArticle(h, {
            props: { file, document: Markdown.decodeDocument(document), wide },
          }),
        ),
    );
});

const DocsPageNoDeps = DocsPageDefinition.make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const path = pathOf(h.props.route).replace(/\/$/u, "");
    const shown = DOCS.find((doc) => doc.path === path);

    return Page(h, {
      title: shown?.title ?? MISSING,
      width: "window",
      actions: h.div.class("contents").children(h.reads.screen.phone ? PhoneContents(h, {}) : null),
      children: [
        SidebarLayer(h, {
          props: {
            title: "Docs",
            navLabel: "Documents",
            groups: DOC_GROUPS.map(({ docs, id, inSection, label }) => ({
              id,
              label,
              items: docs.map((doc) => ({
                to: doc.path,
                label: docLabel(doc, inSection),
                title: doc.title,
                keywords: doc.title,
                active: doc.path === path,
              })),
            })),
          },
        }),
        shown === undefined
          ? Empty(h, {
              title: MISSING,
              description: h.a.attr("href", "/docs").children("Back to the docs"),
              class: "min-h-96 flex-none",
            })
          : shownDocument(h, shown),
      ],
    });
  },
});

const docsLayer = Layer.mergeAll(CopyText.layerBrowser, DrawDiagram.layerBrowser);

export const DocsPage = DocsPageNoDeps.pipe(Component.provide(docsLayer));
