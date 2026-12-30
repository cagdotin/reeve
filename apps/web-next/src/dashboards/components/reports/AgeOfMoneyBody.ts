import { Html } from "effect/ui/html";
import { Schema } from "effect";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { rangeLabel } from "#reports/labels";
import { ageOfMoneyInput } from "#reports/inputs";
import { ageText, ageTone, TREND } from "#reports/age";
import { cn } from "@reeve/ui-next/cn";
import { AgeOfMoneyGraph } from "#reports/components/graphs/AgeOfMoneyGraph";
import { AgeOfMoneySettings } from "#reports/settings";
import { AgeOfMoneyReport as AgeOfMoneyReportQuery } from "#reports/queries/AgeOfMoneyReport";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, scoped, CHART } from "./body.ts";

export const AgeOfMoneyBody = Html.component({
  name: "AgeOfMoneyBody",
  props: bodyProps(AgeOfMoneySettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: AgeOfMoneyReportQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, { ...ageOfMoneyInput(props.settings), ...scoped(props.scope) }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { target } = h.props;

    return WidgetResult(h, {
      result: h.queries.report,
      target,
      onRetry: RetryMessage.ClickedRetry(),
      children: (report) => {
        const { currentAge, end, insufficientData, start, trend } = report;
        const range = rangeLabel(start, end);

        return [
          h.div
            .class("flex items-end justify-between gap-2")
            .children(
              h.div
                .class("grid gap-0.5")
                .children(
                  h.span
                    .class(cn("text-xl font-semibold", ageTone(currentAge)))
                    .children(ageText(currentAge)),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children(currentAge === null ? range : `${TREND[trend]} · ${range}`),
                ),
              insufficientData
                ? h.span.class("text-[11px] text-warning-foreground").children("Incomplete data")
                : null,
            ),
          AgeOfMoneyGraph(h, { report, compact: true, class: CHART }),
        ];
      },
    });
  },
});
