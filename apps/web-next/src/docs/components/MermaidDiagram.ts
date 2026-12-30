import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { ScrollArea } from "@reeve/ui-next/scroll-area";
import { Theme } from "#theme/components/Theme";
import { DrawDiagram } from "../queries/DrawDiagram.ts";
import { ShowSvg } from "../services/ShowSvg.ts";

export const MermaidDiagram = Html.component({
  name: "MermaidDiagram",
  props: Schema.Struct({ chart: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { theme: Theme },
  queries: {
    drawing: {
      query: DrawDiagram,
      args: ({ props, reads }) => ({ chart: props.chart, theme: reads.theme.shown }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Option.match(AsyncResult.value(h.queries.drawing), {
      onNone: () =>
        h.pre
          .key("source")
          .class(
            "my-4 overflow-hidden rounded-lg border bg-card p-3 font-mono text-xs whitespace-pre-wrap",
          )
          .children(h.props.chart),
      onSome: (svg) =>
        ScrollArea(h, { class: "my-4 h-auto rounded-lg border bg-card" })
          .key("drawing")
          .children(
            h.figure
              .class("m-0 flex w-max min-w-full justify-center p-4")
              .attr("aria-label", "Diagram")
              .onMount(ShowSvg({ svg })),
          ),
    }),
});
