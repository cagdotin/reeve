import { Schema } from "effect";
import { Html, Markdown } from "effect/ui/html";
import { bodyOf } from "../headings.ts";
import { docViews } from "./doc-views.ts";

export const DocArticle = Html.component({
  name: "DocArticle",
  props: Schema.Struct({ file: Schema.String, document: Markdown.Document }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { document, file } = h.props;

    return h.article
      .class("text-sm leading-relaxed text-foreground")
      .children(Markdown.viewBlocks(h, bodyOf(document), { views: docViews(file) }));
  },
});
