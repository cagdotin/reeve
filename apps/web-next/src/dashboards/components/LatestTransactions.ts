import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { day, money } from "#books/format";
import { RefreshBook } from "#connection/services/RefreshBook";
import { FlowBar } from "#figures/components/figure-records";
import { flowOf } from "#figures/records";
import { ListTransactions } from "#register/queries/ListTransactions";
import { counterpartWords, LISTED } from "../worklists.ts";
import { RetryMessage } from "./retrying.ts";
import { TargetSchema, WidgetResult } from "./widget-result.ts";

export const LatestTransactions = Html.component({
  name: "LatestTransactions",
  props: Schema.Struct({
    limit: Schema.optional(Schema.Finite),
    target: Schema.NullOr(TargetSchema),
  }),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    latest: {
      query: ListTransactions,
      args: ({ props, reads }) => inBook(reads.book, { limit: props.limit ?? LISTED }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { book } = h.reads;

    return WidgetResult(h, {
      result: h.queries.latest,
      target: h.props.target,
      onRetry: RetryMessage.ClickedRetry(),
      isEmpty: ({ rows }) => rows.length === 0,
      empty: "No transactions yet.",
      children: ({ rows }) => [
        h.ul.class("min-h-0 flex-1 overflow-hidden").children(
          rows.map((row) =>
            h.li
              .key(row.postingId)
              .class("flex h-9 items-center gap-3 border-b text-[13px] last:border-b-0")
              .children(
                FlowBar(h, flowOf(row, row.amount)),
                h.span
                  .class("min-w-0 flex-1 truncate")
                  .children(
                    h.span.class("font-semibold").children(row.payee ?? row.accountName),
                    " ",
                    h.span.class("text-muted-foreground").children(counterpartWords(row)),
                  ),
                h.span
                  .class("text-muted-foreground tabular-nums max-sm:hidden")
                  .children(day(book, row.date)),
                h.span
                  .class(
                    cn("w-20 text-end tabular-nums", row.amount > 0 && "text-success-foreground"),
                  )
                  .children(money(book, row.amount)),
              ),
          ),
        ),
      ],
    });
  },
});
