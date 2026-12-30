import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { CustomGraph } from "#reports/components/graphs/CustomGraph";
import { rangeLabel } from "#reports/labels";
import { RunCustomReport } from "#reports/queries/RunCustomReport";
import { writeTo } from "#api/book-data";
import { reportSettings } from "@reeve/contract/catalog";
import { graphOf } from "../../graph-type.ts";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, scoped } from "./body.ts";

export const CustomBody = Html.component({
  name: "CustomBody",
  props: Schema.Struct({ ...bodyProps(reportSettings.custom).fields, report: Schema.String }),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: RunCustomReport,
      args: ({ props, reads }) => writeTo(reads.book, { id: props.report, ...scoped(props.scope) }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { settings, target } = h.props;

    return WidgetResult(h, {
      result: h.queries.report,
      target,
      onRetry: RetryMessage.ClickedRetry(),
      children: (report) => [
        h.span
          .class("text-xs text-muted-foreground")
          .children(rangeLabel(report.start, report.end)),
        h.div.class("min-h-0 flex-1").children(
          CustomGraph(h, {
            book: h.reads.book,
            report,
            mode: settings.mode ?? "total",
            graph: graphOf(settings.graphType),
            groupBy: settings.groupBy ?? "Category",
            balanceType: settings.balanceType ?? "Payment",
            compact: true,
          }),
        ),
      ],
    });
  },
});
