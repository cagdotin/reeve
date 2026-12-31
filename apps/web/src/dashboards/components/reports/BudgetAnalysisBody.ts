import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { Money } from "#books/components/Money";
import { rangeLabel } from "#reports/labels";
import { budgetAnalysisInput } from "#reports/inputs";
import { BudgetAnalysisGraph } from "#reports/components/graphs/BudgetAnalysisGraph";
import { BudgetAnalysisSettings } from "#reports/settings";
import { BudgetAnalysisReport as BudgetAnalysisReportQuery } from "#reports/queries/BudgetAnalysisReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, CHART, Headline, PLAIN } from "./body.ts";

export const BudgetAnalysisBody = Html.component({
  name: "BudgetAnalysisBody",
  props: bodyProps(BudgetAnalysisSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: BudgetAnalysisReportQuery,
      args: ({ props, reads }) => writeTo(reads.book, budgetAnalysisInput(props.settings)),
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
      children: (report) => {
        const { balanceOnly, graphType, showBalance } = settings;

        return [
          Headline(
            h,
            Money(h, book, { amount: report.endingBalance, tone: "balance", class: PLAIN }),
            rangeLabel(report.start, report.end),
          ),
          BudgetAnalysisGraph(h, {
            book,
            report,
            graphType,
            showBalance,
            balanceOnly,
            compact: true,
            class: CHART,
          }),
        ];
      },
    });
  },
});
