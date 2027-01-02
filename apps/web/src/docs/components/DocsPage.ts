import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html, Markdown } from "effect/ui/html";
import { Empty } from "@reeve/ui/empty";
import { AppRoute } from "#routes";
import { Page } from "#shell/components/Page";
import { Screen } from "#shell/components/Screen";
import { SidebarLayer } from "#shell/components/SidebarLayer";
import { pathOf } from "#shell/place";
import { DOCS_ADDRESS } from "../doc-tabs.ts";
import { DOCS, placeOf } from "../doc-list.ts";
import type { DocEntry } from "../doc-list.ts";
import { documentOf } from "../documents.ts";
import { headingId, sectionsOf } from "../headings.ts";
import { DrawDiagram } from "../queries/DrawDiagram.ts";
import { FollowHash } from "../services/FollowHash.ts";
import { docGroups, docTree } from "../sidebar.ts";
import { docFoot } from "./doc-foot.ts";
import { DocArticle } from "./DocArticle.ts";
import { onThisPage } from "./on-this-page.ts";
import { PhoneContents } from "./PhoneContents.ts";

const MISSING = "No such document";

const DocsPageDefinition = Html.component({
  name: "DocsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Docs"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { screen: Screen },
});

const shownDocument = DocsPageDefinition.fragment((h, { file, path, title }: DocEntry) => {
  const document = Markdown.decodeDocument(documentOf(file));
  const place = placeOf(path);
  return h.div
    .key(file)
    .class("flex min-w-0 justify-center gap-16 px-(--page-gutter) pt-14 pb-20 max-md:pt-8")
    .onMount(FollowHash())
    .children(
      h.div
        .class("w-full max-w-2xl min-w-0")
        .children(
          h.header
            .class("mb-5")
            .children(
              h.p
                .id(headingId(title))
                .class(
                  "scroll-mt-14 text-3xl font-semibold tracking-tight text-balance max-md:text-2xl",
                )
                .children(title),
            ),
          DocArticle(h, { props: { file, document } }),
          place === undefined || sectionsOf(document).some(({ text }) => text === "Next")
            ? null
            : docFoot(h, place.previous, place.next),
        ),
      onThisPage(h, document),
    );
});

const DocsPageNoDeps = DocsPageDefinition.make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const path = pathOf(h.props.route).replace(/\/$/u, "");
    const shown = DOCS.find((doc) => doc.path === path);
    const open = placeOf(path)?.track;
    return Page(h, {
      title: shown?.title ?? MISSING,
      width: "window",
      actions: h.div
        .class("contents")
        .children(
          h.reads.screen.phone && open !== undefined ? PhoneContents(h, { props: { path } }) : null,
        ),
      children: [
        open === undefined
          ? null
          : SidebarLayer(h, {
              props: {
                title: "Docs",
                navLabel: "Documents",
                placeholder: "Find a document",
                groups: docGroups(path),
                tree: { at: path, branches: docTree(open) },
              },
            }),
        shown === undefined
          ? Empty(h, {
              title: MISSING,
              description: h.a.attr("href", DOCS_ADDRESS).children("Back to the docs"),
              class: "min-h-96 flex-none",
            })
          : shownDocument(h, shown),
      ],
    });
  },
});

export const DocsPage = DocsPageNoDeps.pipe(Component.provide(DrawDiagram.layerBrowser));
