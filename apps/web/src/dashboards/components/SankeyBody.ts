import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { SankeyGraph } from "#reports/components/graphs/SankeyGraph";
import { sankeyInput } from "@reeve/contract/report-inputs";
import { nodesThatFit } from "#reports/sankey";
import { rangeLabel } from "#reports/labels";
import { SankeyReport as SankeyReportQuery } from "#api/operations";
import { SankeySettings } from "#reports/settings";
import { WidgetResult } from "./widget-result.ts";
import { bodyProps } from "./report-bodies.ts";

const SankeyBodyMessage = UiSchema.TaggedEnum({
  ClickedRetry: {},
  Measured: { height: Schema.Finite },
});

export const SankeyBody = Html.component({
  name: "SankeyBody",
  props: bodyProps(SankeySettings),
  model: Schema.Struct({ height: Schema.Finite }),
  message: SankeyBodyMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: SankeyReportQuery,
      args: ({ model, props, reads }) =>
        model.height === 0
          ? undefined
          : writeTo(reads.book, sankeyInput(props.settings, nodesThatFit(model.height))),
    },
  },
}).make({
  init: () => ({ height: 0 }),
  update: {
    ClickedRetry: ($) => $.run(RefreshBook.make()),
    Measured: ($, { height }) => $.evolve({ height }),
  },
  view: (h) => {
    const { settings, target } = h.props;
    return h.div.class("contents").children(
      Option.match(AsyncResult.value(h.queries.report), {
        onNone: () => null,
        onSome: ({ end, start, view }) =>
          h.span
            .key("range")
            .class("text-xs text-muted-foreground")
            .children(`${rangeLabel(start, end)} (${view === "budgeted" ? "Budgeted" : "Spent"})`),
      }),
      h.div
        .key("flow")
        .class("flex min-h-0 flex-1 flex-col")
        .onMount(
          HtmlMount.Size().pipe(
            Mount.map(({ height }) => SankeyBodyMessage.Measured({ height: Math.floor(height) })),
          ),
        )
        .children(
          WidgetResult(h, {
            result: h.queries.report,
            target,
            onRetry: SankeyBodyMessage.ClickedRetry(),
            children: (report) => [
              SankeyGraph(h, {
                book: h.reads.book,
                report,
                showPercentages: settings.showPercentages,
                compact: true,
                class: "min-h-0 flex-1",
              }),
            ],
          }),
        ),
    );
  },
});
