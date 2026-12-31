import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { Money } from "#books/components/Money";
import { rangeLabel } from "#reports/labels";
import { netWorthInput } from "#reports/inputs";
import { NetWorthGraph } from "#reports/components/graphs/NetWorthGraph";
import { NetWorthSettings } from "#reports/settings";
import { NetWorthReport as NetWorthReportQuery } from "#reports/queries/NetWorthReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, scoped, CHART, Headline, PLAIN } from "./body.ts";

export const NetWorthBody = Html.component({
  name: "NetWorthBody",
  props: bodyProps(NetWorthSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: NetWorthReportQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, { ...netWorthInput(props.settings), ...scoped(props.scope) }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { book } = h.reads;
    const { settings, target } = h.props;

    return WidgetResult(h, {
      result: h.queries.report,
      target,
      onRetry: RetryMessage.ClickedRetry(),
      children: (report) => [
        Headline(
          h,
          Money(h, book, { amount: report.netWorth, tone: "none", class: PLAIN }),
          h.span.children(
            Money(h, book, { amount: report.totalChange, tone: "balance", class: PLAIN }),
            ` · ${rangeLabel(report.start, report.end)}`,
          ),
        ),
        NetWorthGraph(h, { book, report, mode: settings.mode, compact: true, class: CHART }),
      ],
    });
  },
});
