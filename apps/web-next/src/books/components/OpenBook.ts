import { Book } from "@reeve/contract";
import { Schema } from "effect";
import { Html } from "effect/ui/html";

export const OpenBook = Html.component({
  name: "OpenBook",
  props: Schema.Struct({ book: Book }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => props.book,
}).make({
  init: () => null,
  update: ($) => $.model,
});
