import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { spendingInput } from "#reports/inputs";
import { comparisonLabel, spendingFigures } from "#reports/spending";
import { SpendingGraph } from "#reports/components/graphs/SpendingGraph";
import { spendingWords } from "../../report-words.ts";
import { SpendingSettings } from "#reports/settings";
import { SpendingReport as SpendingReportQuery } from "#reports/queries/SpendingReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, scoped, CHART, Headline } from "./body.ts";

export const SpendingBody = Html.component({
  name: "SpendingBody",
  props: bodyProps(SpendingSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: SpendingReportQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, { ...spendingInput(props.settings), ...scoped(props.scope) }),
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
        const { mode = "single-month" } = settings;

        return [
          Headline(
            h,
            spendingWords(book, spendingFigures(report, mode).difference),
            `than ${comparisonLabel(mode, report).toLowerCase()}`,
          ),
          SpendingGraph(h, { book, report, mode, compact: true, class: CHART }),
        ];
      },
    });
  },
});
