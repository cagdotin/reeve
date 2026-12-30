import type { Book } from "@reeve/contract";
import type { BalanceForecastReport } from "@reeve/contract/catalog";
import { Schema } from "effect";
import type { Html as HtmlTypes } from "effect/ui/html";
import { Html } from "effect/ui/html";
import { writeTo } from "#api/book-data";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { ForecastGraph, SeriesSummary } from "#reports/components/graphs/ForecastGraph";
import { balanceForecastInput } from "#reports/inputs";
import { rangeLabel } from "#reports/labels";
import { BalanceForecastReport as BalanceForecastQuery } from "#reports/queries/BalanceForecastReport";
import { BalanceForecastSettings } from "#reports/settings";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps, Headline, PLAIN, scoped } from "./body.ts";

const headline = <M>(
  h: HtmlTypes.H<M>,
  book: Book,
  { end, lines, start }: BalanceForecastReport,
) => {
  const range = rangeLabel(start, end);

  if (lines.some(({ name }) => name !== "")) {
    return h.div
      .class("min-h-0 shrink overflow-hidden")
      .children(
        h.span.class("text-xs text-muted-foreground").children(range),
        SeriesSummary(h, { book, lines, compact: true }),
      );
  }

  const ending = lines[0]?.endingPoint ?? null;
  const lowest = lines[0]?.lowestPoint ?? null;

  return Headline(
    h,
    ending === null ? "—" : Money(h, book, { amount: ending.balance, class: PLAIN }),
    lowest === null || ending === null || lowest.date === ending.date
      ? range
      : h.span.children(
          `${range} · Low `,
          Money(h, book, { amount: lowest.balance, class: PLAIN }),
        ),
  );
};

export const BalanceForecastBody = Html.component({
  name: "BalanceForecastBody",
  props: bodyProps(BalanceForecastSettings),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: BalanceForecastQuery,
      args: ({ props, reads }) =>
        writeTo(reads.book, {
          ...balanceForecastInput(props.settings, reads.book.settings.budgetType === "tracking"),
          ...scoped(props.scope),
        }),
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
        headline(h, book, report),
        report.chartData.length === 0
          ? h.p.class("text-xs text-muted-foreground").children("No transactions in this forecast.")
          : ForecastGraph(h, {
              book,
              report,
              yAxisBase: settings.yAxisBase,
              compact: true,
              class: "min-h-0 flex-1",
            }),
      ],
    });
  },
});
