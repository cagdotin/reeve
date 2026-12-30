import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Page } from "#shell/components/Page";

export const NotFound = Html.component({
  name: "NotFound",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Page(h, {
      title: "Not found",
      children: [h.p.class("text-sm text-muted-foreground").children("There is no such page.")],
    }),
});
