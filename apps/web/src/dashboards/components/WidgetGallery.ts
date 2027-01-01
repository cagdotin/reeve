import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Pressable } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { Icon } from "@reeve/ui/icon";
import { SlidersHorizontal } from "@reeve/ui/icons";
import { SegmentedToggle } from "@reeve/ui/segmented-toggle";
import { surfaceClass } from "@reeve/ui/surface";
import { ofBook } from "#api/book-data";
import { whenDone } from "#api/operation";
import { AddWidget, ListSavedReports } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { gallerySections, MAKE_YOUR_OWN, placementFor, YOUR_MONEY } from "../gallery.ts";
import type { GalleryEntry } from "../gallery.ts";
import { heightOf } from "../grid-drag.ts";
import { WIDGETS } from "../widget-specs.ts";
import { WidgetPreview } from "./WidgetPreview.ts";

const NEW_REPORT = { w: 6, h: 2 };

export const WidgetGalleryMessage = UiSchema.TaggedEnum({
  PickedSection: { section: Schema.String },
  ClickedEntry: { id: Schema.String },
  SucceededAdd: { id: Schema.String },
  RequestedClose: {},
});

export const WidgetGalleryEvents = UiSchema.TaggedEnum({
  Added: { id: Schema.String },
  Closed: {},
});

const WidgetGalleryDefinition = Html.component({
  name: "WidgetGallery",
  props: Schema.Struct({ open: Schema.Boolean, page: Schema.String }),
  model: Schema.Struct({ section: Schema.String }),
  message: WidgetGalleryMessage,
  events: WidgetGalleryEvents,
  reads: { book: OpenBook },
  queries: { reports: { query: ListSavedReports, args: ofBook } },
});

const CELL = "group/entry relative min-w-0 @min-[45rem]:col-span-(--columns)";

const columns = (count: number) => ({ "--columns": String(count) });

const caption = WidgetGalleryDefinition.fragment((h, name: string, about: string) =>
  h.div
    .class("grid gap-0.5 px-3.5 pt-2.5")
    .children(
      h.span.class("text-sm font-medium").children(name),
      h.span.class("text-xs text-pretty text-muted-foreground").children(about),
    ),
);

const card = WidgetGalleryDefinition.fragment((h, entry: GalleryEntry, adding: boolean) =>
  h.li
    .key(entry.id)
    .class(CELL)
    .style(columns(WIDGETS[entry.type].size.w))
    .children(
      WidgetPreview(h, { key: entry.id, props: { entry } }),
      caption(h, entry.name, entry.about),
      Pressable(h, "bare", "absolute inset-0 rounded-xl")
        .attrs({ "aria-label": `Add ${entry.name}`, title: `Add ${entry.name}` })
        .disabled(adding)
        .on("click", WidgetGalleryMessage.ClickedEntry({ id: entry.id })),
    ),
);

const newReport = WidgetGalleryDefinition.fragment((h) =>
  h.li
    .key("new-report")
    .class(CELL)
    .style(columns(NEW_REPORT.w))
    .children(
      h.a
        .class("block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring")
        .attr("href", AppRoute.ReportCustom.href())
        .children(
          h.div
            .class(
              surfaceClass(
                "placeholder",
                "flex items-center justify-center text-muted-foreground group-hover/entry:bg-row-hover",
              ),
            )
            .style({ height: `${heightOf(NEW_REPORT.h)}px` })
            .children(Icon(h, SlidersHorizontal, "size-6")),
          caption(h, "New custom report", "Group, split and graph transactions any way"),
        ),
    ),
);

export const WidgetGallery = WidgetGalleryDefinition.make({
  init: () => ({ section: YOUR_MONEY }),
  onPropsChange: ({ open }, previous) =>
    open && !previous.open
      ? WidgetGalleryMessage.PickedSection({ section: YOUR_MONEY })
      : undefined,
  update: ($, message) =>
    WidgetGalleryMessage.match(message, {
      PickedSection: ({ section }) => $.evolve({ section }),
      ClickedEntry: ({ id }) => {
        const reports = AsyncResult.getOrElse($.queries.reports, () => []);
        const entry = gallerySections(reports)
          .flatMap(({ entries }) => entries)
          .find((each) => each.id === id);
        return entry === undefined
          ? $.model
          : $.run(
              AddWidget.make({
                params: { book: $.reads.book.id, pageId: $.props.page },
                payload: placementFor(entry),
              }).pipe(
                Command.map(
                  whenDone((widget) => WidgetGalleryMessage.SucceededAdd({ id: widget.id })),
                ),
              ),
            );
      },
      SucceededAdd: ({ id }) => $.emit(WidgetGalleryEvents.Added({ id })),
      RequestedClose: () => $.emit(WidgetGalleryEvents.Closed()),
    }),
  view: (h, model) => {
    const sections = gallerySections(AsyncResult.getOrElse(h.queries.reports, () => []));
    const adding = h.isRunning(AddWidget);
    const shown = sections.find(({ label }) => label === model.section);
    return Dialog(h, {
      key: "gallery",
      open: h.props.open,
      class:
        "h-[calc(var(--window-height)-2rem)] max-h-[64rem] max-w-[76.625rem] max-sm:h-[calc(var(--window-height)-3rem)]",
      title: "Add a widget",
      description: "Shown with your own figures, at the size you get. Click one to add it.",
      onClose: WidgetGalleryMessage.RequestedClose(),
      panelKey: model.section,
      bar: h.div.class("shrink-0 overflow-x-auto px-6 pb-4 no-scrollbar").children(
        SegmentedToggle(h, {
          key: "section",
          label: "Kind of widget",
          items: sections.map(({ label }) => ({ value: label, label })),
          value: model.section,
          onPick: (section) => WidgetGalleryMessage.PickedSection({ section }),
        }),
      ),
      children: [
        shown === undefined
          ? null
          : h.section
              .class("@container")
              .attr("aria-label", shown.label)
              .children(
                h.ul
                  .class(
                    "grid grid-cols-[minmax(0,1fr)] items-start gap-x-3 gap-y-8 @min-[45rem]:grid-cols-12",
                  )
                  .children(
                    shown.entries.map((entry) => card(h, entry, adding)),
                    shown.label === MAKE_YOUR_OWN ? newReport(h) : null,
                  ),
              ),
      ],
    });
  },
});
