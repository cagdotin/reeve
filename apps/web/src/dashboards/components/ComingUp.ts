import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { inBook } from "#api/book-data";
import { ListScheduledTransactions } from "#api/operations";
import { day, money } from "#books/format";
import { FlowBar } from "#figures/components/figure-records";
import { UPCOMING_DAYS } from "../widget-specs.ts";
import { dueWithin, LISTED, nothingDue } from "../worklists.ts";
import { widget } from "./widget.ts";
import { TargetSchema } from "./widget-result.ts";

export const ComingUp = widget({
  name: "ComingUp",
  props: Schema.Struct({
    daysAhead: Schema.optional(Schema.Finite),
    limit: Schema.optional(Schema.Finite),
    target: Schema.NullOr(TargetSchema),
  }),
  query: ListScheduledTransactions,
  input: (book, { daysAhead = UPCOMING_DAYS }) =>
    inBook(book, { upcomingLength: `${daysAhead}-day` }),
  view: (h, { answer, book, props: { daysAhead: days = UPCOMING_DAYS, limit = LISTED } }) => {
    const due = dueWithin(answer, { days, limit, today: today() });
    return due.length === 0
      ? nothingDue(days)
      : [
          h.ul.class("min-h-0 flex-1 overflow-hidden").children(
            due.map((row) =>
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
        ];
  },
});
