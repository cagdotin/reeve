import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import type { Component, View } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";
import { cn } from "../cn.ts";
import type { Box } from "./geometry/bars.ts";
import { tooltipTransform } from "./geometry/hit.ts";
import type { Point } from "./geometry/path.ts";
import { CHART_COLORS } from "./theme.ts";

export const ChartReport = UiSchema.TaggedEnum({
  Resized: { width: Schema.Finite, height: Schema.Finite },
  MovedPointer: { x: Schema.Finite, y: Schema.Finite },
  LeftChart: {},
});

type Report = typeof ChartReport.Type;

const listen = (node: HTMLElement, signal: AbortSignal, send: (report: Report) => void) => {
  const point = (event: PointerEvent) => {
    const { left, top } = node.getBoundingClientRect();

    send(ChartReport.MovedPointer({ x: event.clientX - left, y: event.clientY - top }));
  };

  const leave = () => {
    send(ChartReport.LeftChart());
  };

  node.addEventListener("pointermove", point, { signal });
  node.addEventListener("pointerdown", point, { signal });
  node.addEventListener("pointercancel", leave, { signal });

  node.addEventListener(
    "pointerleave",
    (event) => {
      if (event.pointerType !== "touch") {
        leave();
      }
    },
    { signal },
  );

  node.ownerDocument.addEventListener(
    "pointerdown",
    (event) => {
      if (event.target instanceof Node && !node.contains(event.target)) {
        leave();
      }
    },
    { signal, capture: true },
  );

  node.ownerDocument.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        leave();
      }
    },
    { signal },
  );
};

export const WatchChart = Mount.makeStream("charts/WatchChart", {}, (node: HTMLElement) =>
  Stream.merge(
    HtmlMount.size(node).pipe(
      Stream.map(({ width, height }) =>
        ChartReport.Resized({ width: Math.floor(width), height: Math.floor(height) }),
      ),
    ),
    Stream.callback<Report>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const controller = new AbortController();

          listen(node, controller.signal, (report) => {
            Queue.offerUnsafe(queue, report);
          });

          return controller;
        }),
        (controller) =>
          Effect.sync(() => {
            controller.abort();
          }),
      ),
    ),
  ),
);

const ChartMessage = UiSchema.TaggedEnum({
  Reported: { report: ChartReport },
  PressedKey: { key: Schema.Literals(["ArrowLeft", "ArrowRight", "Home", "End", "Enter"]) },
  Focused: {},
  Blurred: {},
});

const isChartKey = Schema.is(ChartMessage.cases.PressedKey.fields.key);

const ChartState = Html.component({
  name: "ChartState",
  props: Schema.Struct({ count: Schema.Finite }),
  model: Schema.Struct({
    width: Schema.Finite,
    height: Schema.Finite,
    pointer: Schema.NullOr(Schema.Struct({ x: Schema.Finite, y: Schema.Finite })),
    index: Schema.Finite,
    keyed: Schema.Boolean,
  }),
  message: ChartMessage,
  restore: false,
}).make({
  init: () => ({ width: 0, height: 0, pointer: null, index: 0, keyed: false }),
  update: {
    Reported: ($, { report }) =>
      ChartReport.match(report, {
        Resized: ({ width, height }) => $.evolve({ width, height }),
        MovedPointer: ({ x, y }) => $.evolve({ pointer: { x, y }, keyed: false }),
        LeftChart: () => $.evolve({ pointer: null, keyed: false }),
      }),
    PressedKey: ($, { key }) => {
      const last = $.props.count - 1;
      const { index, keyed } = $.model;
      const step = keyed ? 1 : 0;

      const reached = {
        ArrowLeft: index - step,
        ArrowRight: index + step,
        Home: 0,
        End: last,
        Enter: index,
      }[key];

      return $.evolve({
        pointer: null,
        index: Math.max(0, Math.min(reached, last)),
        keyed: key === "Enter" ? !keyed : true,
      });
    },
    Focused: ($) => ($.model.pointer === null ? $.evolve({ keyed: true }) : $.model),
    Blurred: ($) => $.evolve({ keyed: false }),
  },
  parts: (p, model) => ({
    width: model.width,
    height: model.height,
    pointer: model.pointer,
    index: model.keyed && p.props.count > 0 ? Math.min(model.index, p.props.count - 1) : null,
    frame: p.part("div", (frame) =>
      frame.onMount(WatchChart().pipe(Mount.map((report) => ChartMessage.Reported({ report })))),
    ),
    reader: p.part("div", (reader) =>
      reader
        .attrs({ role: "application", tabindex: "0" })
        .on("focus", ChartMessage.Focused())
        .on("blur", ChartMessage.Blurred())
        .on(
          "keydown",
          ({ key, alt, ctrl, meta }) =>
            isChartKey(key) && !alt && !ctrl && !meta
              ? ChartMessage.PressedKey({ key })
              : undefined,
          { preventDefault: true },
        ),
    ),
  }),
});

type ChartParts = Component.Headless.Parts<typeof ChartState>;

export interface Shown<M, R> {
  readonly at: Point;
  readonly within: Box;
  readonly content: View.Content<M, R>;
}

export interface Drawing<M, R, S> {
  readonly drawn: View.Content<M, R>;
  readonly shown: Shown<M, S> | null;
}

export interface ChartFrameOptions {
  readonly key: string;
  readonly label: string;
  readonly class?: string | undefined;
  readonly busy?: boolean | undefined;
}

export interface ChartView {
  readonly width: number;
  readonly height: number;
  readonly pointer: Point | null;
  readonly index: number | null;
}

const READER =
  "absolute inset-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring touch-pan-y";

export const ChartFrame = <M, R, S>(
  h: Html.H<M>,
  options: ChartFrameOptions & {
    readonly count: number;
    readonly draw: (view: ChartView) => Drawing<M, R, S>;
  },
) => {
  const readable = options.count > 0;

  const content = (chart: ChartParts) => {
    const reader = readable ? chart.reader(h.div) : h.div.attr("role", "group");

    if (chart.width === 0 || chart.height === 0) {
      return reader.class(READER).attr("aria-label", options.label);
    }

    const { drawn, shown } = options.draw(chart);

    return reader
      .class(READER)
      .attr("aria-label", options.label)
      .children(
        h.svg
          .class("absolute inset-0 overflow-hidden")
          .attrs({
            width: String(chart.width),
            height: String(chart.height),
            viewBox: `0 0 ${chart.width} ${chart.height}`,
          })
          .children(drawn),
        h.div.attr("aria-live", chart.index === null ? "off" : "polite").children(
          shown === null
            ? null
            : h.div
                .key("tooltip")
                .attr("data-slot", "chart-tooltip")
                .class(
                  "pointer-events-none absolute top-0 left-0 z-10 motion-safe:transition-transform motion-safe:duration-400 motion-safe:ease-[ease]",
                )
                .style({ transform: tooltipTransform(shown.at, shown.within) })
                .children(shown.content),
        ),
      );
  };

  return ChartState(h, {
    key: options.key,
    props: { count: options.count },
    view: (chart) =>
      chart
        .frame(h.div)
        .attr("data-slot", "chart")
        .class(
          cn(
            CHART_COLORS,
            "relative min-h-0 min-w-0 transition-opacity",
            options.busy === true && "opacity-60",
            options.class,
          ),
        )
        .children(content(chart)),
  });
};

export const remembered = <A>(make: (width: number, height: number) => A) => {
  let last: { readonly width: number; readonly height: number; readonly made: A } | null = null;

  return ({ width, height }: ChartView) => {
    if (last?.width !== width || last.height !== height) {
      last = { width, height, made: make(width, height) };
    }

    return last.made;
  };
};
