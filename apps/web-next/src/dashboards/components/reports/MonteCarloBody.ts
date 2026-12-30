import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { monteCarloInput } from "#reports/inputs";
import { tenths } from "#reports/labels";
import { MonteCarloGraph } from "#reports/components/graphs/MonteCarloGraph";
import { MonteCarloSettings } from "#reports/settings";
import { MonteCarloReport as MonteCarloReportQuery } from "#reports/queries/MonteCarloReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, Headline } from "./body.ts";

export const MonteCarloBody = Html.component({
  name: "MonteCarloBody",
  props: bodyProps(MonteCarloSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: MonteCarloReportQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, monteCarloInput(props.settings, { todaysMoney: true })),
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
      children: (report) => {
        const { currentAge = 60 } = report.config;

        return [
          Headline(
            h,
            `${tenths(report.successRate * 100)}%`,
            `Success rate to age ${currentAge + report.horizonYears}`,
          ),
          MonteCarloGraph(h, {
            book,
            bands: report.percentileBands,
            startAge: currentAge,
            compact: true,
            class: "min-h-0 flex-1",
          }),
        ];
      },
    });
  },
});
