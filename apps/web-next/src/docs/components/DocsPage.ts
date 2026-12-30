import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { AppRoute } from "#routes";
import { Page } from "#shell/components/Page";
import { SidebarLayer } from "#shell/components/SidebarLayer";
import { pathOf } from "#shell/place";
import { DOC_TREE, docLabel, DOCS } from "../doc-list.ts";
import type { DocEntry } from "../doc-list.ts";

const GROUPS = [
  { id: "top", label: undefined, docs: DOC_TREE.top, inSection: false },
  ...DOC_TREE.sections.map(({ docs, label }) => ({ id: label, label, docs, inSection: true })),
];

const entry = (doc: DocEntry, inSection: boolean, path: string) => ({
  to: doc.path,
  label: docLabel(doc, inSection),
  title: doc.title,
  keywords: doc.title,
  active: doc.path === path,
});

export const DocsPage = Html.component({
  name: "DocsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Docs"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const path = pathOf(h.props.route);

    return Page(h, {
      title: DOCS.find((doc) => doc.path === path)?.title ?? "Docs",
      width: "window",
      children: [
        SidebarLayer(h, {
          props: {
            title: "Docs",
            navLabel: "Documents",
            groups: GROUPS.map(({ docs, id, inSection, label }) => ({
              id,
              label,
              items: docs.map((doc) => entry(doc, inSection, path)),
            })),
          },
        }),
        h.p
          .class("p-(--page-gutter) text-sm text-muted-foreground")
          .children("This page is not ported yet."),
      ],
    });
  },
});
