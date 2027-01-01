import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { ofBook } from "#api/book-data";
import { BankStatus } from "#api/operations";
import { KeySetup } from "#banks/components/KeySetup";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { LivePart } from "./live-part.ts";

export const BankKey = Html.component({
  name: "BankKey",
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: { status: { query: BankStatus, args: ofBook } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    LivePart(h, {
      title: "Your key",
      book: "On this computer",
      children: QueryBody(h, h.queries.status, ({ applicationId, redirectUrl }) =>
        h.div.class("-my-4").children(
          KeySetup(h, {
            key: `key:${applicationId ?? "none"}`,
            props: { applicationId, redirectUrl },
          }),
        ),
      ),
    }),
});
