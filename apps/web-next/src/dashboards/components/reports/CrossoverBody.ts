import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { crossoverInput } from "#reports/inputs";
import { CrossoverGraph } from "#reports/components/graphs/CrossoverGraph";
import { crossoverWords } from "../../report-words.ts";
import { CrossoverSettings } from "#reports/settings";
import { CrossoverReport as CrossoverReportQuery } from "#reports/queries/CrossoverReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, CHART, Headline } from "./body.ts";

export const CrossoverBody = Html.component({
  name: "CrossoverBody",
  props: bodyProps(CrossoverSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: CrossoverReportQuery,
      args: ({ props, reads }) => writeTo(reads.book, crossoverInput(props.settings)),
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
        const { away, month } = crossoverWords(report);

        return [
          Headline(h, away, month),
          CrossoverGraph(h, { book, report, compact: true, class: CHART }),
        ];
      },
    });
  },
});
