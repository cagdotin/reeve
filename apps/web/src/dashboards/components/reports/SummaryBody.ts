import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { SummaryValue } from "#reports/components/report-parts";
import { summaryInput } from "#reports/inputs";
import { rangeLabel } from "#reports/labels";
import { SummaryReport as SummaryReportQuery } from "#reports/queries/SummaryReport";
import { SummarySettings } from "#reports/settings";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, scoped } from "./body.ts";

export const SummaryBody = Html.component({
  name: "SummaryBody",
  props: Schema.Struct({ ...bodyProps(SummarySettings).fields, fontSize: Schema.Finite }),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: SummaryReportQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, { ...summaryInput(props.settings), ...scoped(props.scope) }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { fontSize, settings, target } = h.props;

    return WidgetResult(h, {
      result: h.queries.report,
      target,
      onRetry: RetryMessage.ClickedRetry(),
      children: ({ end, start, total }) => [
        h.div.class("flex flex-1 flex-col items-center justify-center gap-1").children(
          SummaryValue(h, {
            book: h.reads.book,
            value: total,
            percentage: settings.content?.type === "percentage",
            size: fontSize,
          }),
          h.span.class("text-xs text-muted-foreground").children(rangeLabel(start, end)),
        ),
      ],
    });
  },
});
