import type { Widget as WidgetData } from "@reeve/contract/catalog";
import { Widget } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, Mount, UiSchema } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { RevealNearest } from "@reeve/ui/reveal";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { arrowed, DirectionSchema } from "../arranging.ts";
import {
  columnWidth,
  describeBox,
  DragKindSchema,
  DragSchema,
  frameOf,
  gridHeight,
  heldFrame,
  isNarrow,
  layoutDuring,
  layoutOf,
} from "../grid-drag.ts";
import type { Drag, Frame } from "../grid-drag.ts";
import { boxOf, BoxSchema, changedBoxes, readingOrder } from "../grid-layout.ts";
import type { Box } from "../grid-layout.ts";
import { ArrangeWidgets } from "../services/ArrangeWidgets.ts";
import { minOf } from "../widget-specs.ts";
import { WidgetCard } from "./WidgetCard.ts";

export const DashboardGridMessage = UiSchema.TaggedEnum({
  Measured: { width: Schema.Finite },
  Grabbed: { id: Schema.String, kind: DragKindSchema, x: Schema.Finite, y: Schema.Finite },
  Dragged: { x: Schema.Finite, y: Schema.Finite },
  Dropped: {},
  CancelledDrag: {},
  PressedArrow: { id: Schema.String, direction: DirectionSchema, resize: Schema.Boolean },
  ChangedWidgets: {},
  SucceededArrange: {},
  FailedArrange: FailureSchema.fields,
});

const DashboardGridDefinition = Html.component({
  name: "DashboardGrid",
  props: Schema.Struct({
    widgets: Schema.Array(Widget),
    dashboards: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
    editing: Schema.Boolean,
    added: Schema.optional(Schema.NullOr(Schema.String)),
  }),
  model: Schema.Struct({
    width: Schema.Finite,
    drag: Schema.NullOr(DragSchema),
    pending: Schema.NullOr(Schema.Array(BoxSchema)),
    saving: Schema.Finite,
    announcement: Schema.String,
  }),
  message: DashboardGridMessage,
  reads: { book: OpenBook },
});

const steps = DashboardGridDefinition.update(($) => $.model);

type Step = Parameters<typeof steps>[0];

const minFor = (widgets: readonly WidgetData[], id: string) =>
  minOf(widgets.find((widget) => widget.id === id)?.type);

const previewOf = (
  widgets: readonly WidgetData[],
  layout: readonly Box[],
  drag: Drag,
  width: number,
) => layoutDuring(layout, drag, columnWidth(width), minFor(widgets, drag.id));

const arrangeAs = ($: Step, next: readonly Box[], announcement: string) => {
  const changes = changedBoxes($.props.widgets.map(boxOf), next);
  return changes.length === 0
    ? $.evolve({ drag: null, announcement })
    : $.evolve({ drag: null, announcement, pending: next, saving: (saving) => saving + 1 }).run(
        ArrangeWidgets.make(
          writeTo($.reads.book, {
            widgets: changes.map(({ h: height, id, w: width, x, y }) => ({
              id,
              x,
              y,
              width,
              height,
            })),
          }),
        ).pipe(
          Command.match({
            onSuccess: () => DashboardGridMessage.SucceededArrange(),
            onFailure: (problem) => DashboardGridMessage.FailedArrange(describeFailure(problem)),
          }),
        ),
      );
};

const styleOf = ({ height, left, top, width }: Frame) => ({
  left: `${left}px`,
  top: `${top}px`,
  width: `${width}px`,
  height: `${height}px`,
});

export const DashboardGrid = DashboardGridDefinition.make({
  init: () => ({ width: 0, drag: null, pending: null, saving: 0, announcement: "" }),
  onPropsChange: ({ widgets }, previous) =>
    changedBoxes(previous.widgets.map(boxOf), widgets.map(boxOf)).length === 0
      ? undefined
      : DashboardGridMessage.ChangedWidgets(),
  update: ($, message) => {
    const { widgets } = $.props;
    const { drag, pending, saving, width } = $.model;
    const layout = layoutOf(widgets, pending);
    return DashboardGridMessage.match(message, {
      Measured: ({ width: measured }) => $.evolve({ width: measured }),
      Grabbed: ({ id, kind, x, y }) =>
        $.evolve({ drag: { id, kind, from: { x, y }, to: { x, y } } }),
      Dragged: (to) => (drag === null ? $.model : $.evolve({ drag: { ...drag, to } })),
      Dropped: () =>
        drag === null
          ? $.model
          : arrangeAs($, previewOf(widgets, layout, drag, width), $.model.announcement),
      CancelledDrag: () => $.evolve({ drag: null }),
      PressedArrow: ({ direction, id, resize }) => {
        const stacked = isNarrow(width);
        const next = arrowed(layout, { direction, id, resize, stacked, min: minFor(widgets, id) });
        return arrangeAs($, next, describeBox(next, id, stacked));
      },
      ChangedWidgets: () => (saving === 0 ? $.evolve({ pending: null }) : $.model),
      SucceededArrange: () => $.evolve({ saving: saving - 1 }),
      FailedArrange: (problem) =>
        $.evolve({ saving: saving - 1, pending: null }).run(notifyFailure(problem)),
    });
  },
  view: (h, { announcement, drag, pending, width }) => {
    const { added, dashboards, editing, widgets } = h.props;
    const layout = layoutOf(widgets, pending);
    const narrow = isNarrow(width);
    const column = columnWidth(width);
    const order = readingOrder(layout);
    const shown = drag === null ? layout : previewOf(widgets, layout, drag, width);
    const cards = narrow
      ? order.flatMap(({ id }) => widgets.filter((widget) => widget.id === id))
      : widgets;
    const card = (widget: WidgetData) => {
      const place = order.findIndex(({ id }) => id === widget.id);
      return WidgetCard(h, {
        key: widget.id,
        props: {
          widget,
          dashboards,
          arrange: editing
            ? { stacked: narrow, first: place === 0, last: place === order.length - 1 }
            : null,
        },
        onEmit: {
          Grabbed: ({ x, y }) =>
            DashboardGridMessage.Grabbed({ id: widget.id, kind: "move", x, y }),
          PressedArrow: ({ direction, resize }) =>
            DashboardGridMessage.PressedArrow({ id: widget.id, direction, resize }),
        },
      });
    };

    const placed = (widget: WidgetData) => {
      const frame = frameOf(shown.find(({ id }) => id === widget.id) ?? boxOf(widget), column);
      const held = drag?.id === widget.id ? drag : null;
      const origin = layout.find(({ id }) => id === widget.id);
      const holding = held !== null && origin !== undefined;
      return h.div
        .key(widget.id)
        .style(narrow ? { height: `${frame.height}px` } : {})
        .children(
          holding
            ? h.div
                .key("target")
                .class("absolute rounded-xl border-2 border-dashed border-ring/50 bg-accent/40")
                .attr("aria-hidden", "true")
                .style(styleOf(frame))
            : null,
          h.div
            .key("card")
            .class(
              cn(
                narrow ? "relative h-full" : "absolute",
                !narrow && !holding && "transition-[left,top,width,height] duration-200 ease-out",
                holding && "z-10 opacity-90 shadow-lg",
              ),
            )
            .style(narrow ? {} : styleOf(holding ? heldFrame(origin, held, column) : frame))
            .children(
              card(widget),
              widget.id === added
                ? h.span
                    .key("added")
                    .class("pointer-events-none absolute inset-0")
                    .attr("aria-hidden", "true")
                    .onMount(RevealNearest())
                : null,
              editing && !narrow
                ? h.span
                    .key("resize")
                    .class(
                      "absolute right-0.5 bottom-0.5 size-4 cursor-se-resize touch-none rounded-br-lg border-r-2 border-b-2 border-current text-muted-foreground/40 hover:text-foreground/60",
                    )
                    .attrs({ role: "presentation", title: "Resize" })
                    .on(
                      "pointerdown",
                      ({ button, x, y }) =>
                        button === 0
                          ? DashboardGridMessage.Grabbed({ id: widget.id, kind: "resize", x, y })
                          : undefined,
                      { capturePointer: true, preventDefault: true },
                    )
                : null,
            ),
        );
    };

    return h.div
      .class(
        cn(
          narrow ? "grid grid-cols-[minmax(0,1fr)] gap-3" : "relative",
          drag !== null && "cursor-grabbing select-none",
        ),
      )
      .style(narrow ? {} : { height: `${gridHeight(shown)}px` })
      .onMount(
        HtmlMount.Size().pipe(
          Mount.map((size) => DashboardGridMessage.Measured({ width: size.width })),
        ),
      )
      .on("pointermove", ({ x, y }) =>
        drag === null ? undefined : DashboardGridMessage.Dragged({ x, y }),
      )
      .on("pointerup", () => (drag === null ? undefined : DashboardGridMessage.Dropped()))
      .on("pointercancel", DashboardGridMessage.CancelledDrag())
      .children(
        h.div
          .key("announcement")
          .class("sr-only")
          .attr("aria-live", "polite")
          .children(announcement),
        width === 0 ? null : cards.map(placed),
      );
  },
});
