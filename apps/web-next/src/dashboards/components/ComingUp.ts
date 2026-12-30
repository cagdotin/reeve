import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { day, money } from "#books/format";
import { RefreshBook } from "#connection/services/RefreshBook";
import { FlowBar } from "#figures/components/figure-records";
import { ListScheduledTransactions } from "#schedules/queries/ListScheduledTransactions";
import { UPCOMING_DAYS } from "../widget-specs.ts";
import { dueWithin, LISTED, nothingDue } from "../worklists.ts";
import { RetryMessage } from "./retrying.ts";
import { TargetSchema, WidgetResult } from "./widget-result.ts";

export const ComingUp = Html.component({
  name: "ComingUp",
  props: Schema.Struct({
    daysAhead: Schema.optional(Schema.Finite),
    limit: Schema.optional(Schema.Finite),
    target: Schema.NullOr(TargetSchema),
  }),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    scheduled: {
      query: ListScheduledTransactions,
      args: ({ props, reads }) =>
        inBook(reads.book, { upcomingLength: `${props.daysAhead ?? UPCOMING_DAYS}-day` }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { book } = h.reads;
    const days = h.props.daysAhead ?? UPCOMING_DAYS;
    const upcoming = { days, limit: h.props.limit ?? LISTED, today: today() };

    return WidgetResult(h, {
      result: h.queries.scheduled,
      target: h.props.target,
      onRetry: RetryMessage.ClickedRetry(),
      isEmpty: (rows) => dueWithin(rows, upcoming).length === 0,
      empty: nothingDue(days),
      children: (rows) => [
        h.ul.class("min-h-0 flex-1 overflow-hidden").children(
          dueWithin(rows, upcoming).map((row) =>
            h.li
              .key(row.id)
              .class("flex h-9 items-center gap-3 border-b text-[13px] last:border-b-0")
              .children(
                FlowBar(h, row.amount > 0 ? "in" : "out"),
                h.span
                  .class("min-w-0 flex-1 truncate font-semibold")
                  .children(row.scheduleName ?? row.payee ?? "Schedule"),
                h.span.class("text-muted-foreground tabular-nums").children(day(book, row.date)),
                h.span.class("w-20 text-end tabular-nums").children(money(book, row.amount)),
              ),
          ),
        ),
      ],
    });
  },
});
