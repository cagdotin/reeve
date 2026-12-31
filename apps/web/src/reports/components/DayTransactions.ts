import type { RegisterRow } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { X } from "@reeve/ui/icons";
import { surfaceClass } from "@reeve/ui/surface";
import { inBook } from "#api/book-data";
import { ListTransactions } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { QueryBody } from "#shell/components/Page";
import { Amount } from "./report-parts.ts";

const DayTransactionsMessage = UiSchema.TaggedEnum({ ClickedClose: {} });

export const DayTransactionsEvents = UiSchema.TaggedEnum({ Closed: {} });

const about = ({ counterpart, notes }: RegisterRow) =>
  "name" in counterpart ? counterpart.name : (notes ?? "");

export const DayTransactions = Html.component({
  name: "DayTransactions",
  props: Schema.Struct({ day: Schema.String }),
  model: Schema.Null,
  message: DayTransactionsMessage,
  events: DayTransactionsEvents,
  reads: { book: OpenBook },
  queries: {
    transactions: {
      query: ListTransactions,
      args: ({ props, reads }) => inBook(reads.book, { from: props.day, to: props.day }),
      dropPrevious: true,
    },
  },
}).make({
  init: () => null,
  update: ($) => $.emit(DayTransactionsEvents.Closed()),
  view: (h) => {
    const { book } = h.reads;
    return h.div.class(surfaceClass("card")).children(
      h.div
        .class("flex h-9 items-center border-b px-3 text-sm font-medium")
        .children(
          day(book, h.props.day),
          Button(h, { variant: "ghost", size: "icon", class: "ms-auto" })
            .attr("aria-label", "Close")
            .on("click", DayTransactionsMessage.ClickedClose())
            .children(Icon(h, X)),
        ),
      QueryBody(h, h.queries.transactions, ({ rows }) =>
        rows.length === 0
          ? h.p.class("p-4 text-center text-sm text-muted-foreground").children("No transactions.")
          : h.div.children(
              rows.map((row) =>
                h.div
                  .key(row.postingId)
                  .class("flex h-8 items-center gap-3 border-b px-3 text-sm last:border-b-0")
                  .children(
                    h.span.class("w-40 truncate").children(row.payee ?? "—"),
                    h.span.class("w-32 truncate text-muted-foreground").children(row.accountName),
                    h.span.class("flex-1 truncate text-muted-foreground").children(about(row)),
                    Amount(h, book, row.amount),
                  ),
              ),
            ),
      ),
    );
  },
});
