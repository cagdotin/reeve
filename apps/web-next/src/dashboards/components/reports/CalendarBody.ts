import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { calendarInput } from "#reports/inputs";
import { MonthGraph } from "#reports/components/graphs/CalendarGraph";
import { CalendarSettings } from "#reports/settings";
import { CalendarReport as CalendarReportQuery } from "#reports/queries/CalendarReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, scoped } from "./body.ts";

export const CalendarBody = Html.component({
  name: "CalendarBody",
  props: bodyProps(CalendarSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: CalendarReportQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, { ...calendarInput(props.settings), ...scoped(props.scope) }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { book } = h.reads;
    const { target } = h.props;

    return WidgetResult(h, {
      result: h.queries.report,
      target,
      onRetry: RetryMessage.ClickedRetry(),
      children: (report) => [
        h.div
          .class(
            "grid min-h-0 flex-1 auto-cols-[minmax(10rem,1fr)] grid-flow-col gap-4 overflow-hidden",
          )
          .children(
            report.months.toReversed().map((month) =>
              h.div
                .key(month.month)
                .class("contents")
                .children(MonthGraph(h, { book, month, compact: true })),
            ),
          ),
      ],
    });
  },
});
