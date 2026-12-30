import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { Money } from "#books/components/Money";
import { rangeLabel } from "#reports/labels";
import { cashFlowInput } from "#reports/inputs";
import { CashFlowGraph } from "#reports/components/graphs/CashFlowGraph";
import { CashFlowSettings } from "#reports/settings";
import { CashFlowReport as CashFlowReportQuery } from "#reports/queries/CashFlowReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, scoped, CHART, Headline, PLAIN } from "./body.ts";

export const CashFlowBody = Html.component({
  name: "CashFlowBody",
  props: bodyProps(CashFlowSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: CashFlowReportQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, { ...cashFlowInput(props.settings), ...scoped(props.scope) }),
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
        Headline(
          h,
          Money(h, book, {
            amount: report.totalIncome + report.totalExpenses + report.totalTransfers,
            tone: "balance",
            class: PLAIN,
          }),
          rangeLabel(report.start, report.end),
        ),
        h.div.class("flex gap-4 text-xs text-muted-foreground").children(
          h.span.children(
            "Income ",
            Money(h, book, { amount: report.totalIncome, tone: "none", class: "text-foreground" }),
          ),
          h.span.children(
            "Expenses ",
            Money(h, book, {
              amount: report.totalExpenses,
              tone: "none",
              class: "text-foreground",
            }),
          ),
        ),
        CashFlowGraph(h, { book, report, showBalance: false, compact: true, class: CHART }),
      ],
    });
  },
});
