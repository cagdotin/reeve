import { Schema } from "effect";
import { cn } from "@reeve/ui/cn";
import { inBook } from "#api/book-data";
import { ListTransactions } from "#api/operations";
import { day, money } from "#books/format";
import { FlowBar } from "#figures/components/figure-records";
import { flowOf } from "#figures/records";
import { counterpartWords, LISTED } from "../worklists.ts";
import { widget } from "./widget.ts";
import { TargetSchema } from "./widget-result.ts";
import { ROW_LINE, ROW_NAME, WidgetRow, WidgetRows } from "./widget-rows.ts";

export const LatestTransactions = widget({
  name: "LatestTransactions",
  props: Schema.Struct({
    limit: Schema.optional(Schema.Finite),
    target: Schema.NullOr(TargetSchema),
  }),
  query: ListTransactions,
  input: (book, { limit = LISTED }) => inBook(book, { limit }),
  view: (h, { answer: { rows }, book }) =>
    rows.length === 0
      ? "No transactions yet."
      : [
          WidgetRows(h).children(
            rows.map((row) =>
              WidgetRow(h, row.postingId).children(
                h.div
                  .class(ROW_LINE)
                  .children(
                    FlowBar(h, flowOf(row, row.amount)),
                    h.span
                      .class(ROW_NAME)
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
                        cn(
                          "w-20 text-end tabular-nums",
                          row.amount > 0 && "text-success-foreground",
                        ),
                      )
                      .children(money(book, row.amount)),
                  ),
              ),
            ),
          ),
        ],
});
