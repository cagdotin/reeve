import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Page } from "#shell/components/Page";

export const NotPorted = Html.component({
  name: "NotPorted",
  props: Schema.Struct({ title: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      title: h.props.title,
      children: [
        h.p.class("text-sm text-muted-foreground").children("This page is not ported yet."),
      ],
    }),
});
