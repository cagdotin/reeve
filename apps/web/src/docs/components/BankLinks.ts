import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { ofBook } from "#api/book-data";
import { BankStatus } from "#api/operations";
import { Consents } from "#banks/components/Consents";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { LivePart } from "./live-part.ts";

export const BankLinks = Html.component({
  name: "BankLinks",
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: { status: { query: BankStatus, args: ofBook } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    LivePart(h, {
      title: "Your banks",
      book: h.reads.book.settings.name,
      children: QueryBody(h, h.queries.status, (status) =>
        status.configured
          ? Consents(h, { key: "consents", props: { status } })
          : h.p
              .class("text-muted-foreground")
              .children("Save your key in the step above. Then you can add a bank here."),
      ),
    }),
});
