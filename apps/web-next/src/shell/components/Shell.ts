import { Book } from "@reeve/contract";
import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { BootSchema } from "#boot";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { pageAt } from "#pages";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { loadPart } from "#load-part";
import { AppRoute } from "#routes";
import { ArrivalSchema } from "../place.ts";
import type { Arrival } from "../place.ts";
import { Frame } from "./Frame.ts";
import { Overlays } from "./Overlays.ts";
import { Trail, TrailMessage } from "./Trail.ts";
import { VisitSchema } from "../trail.ts";

const Launcher = Component.lazy(
  "Launcher",
  loadPart(
    () => import("#launcher/components/Launcher"),
    (module) => module.Launcher,
  ),
);

const ShellMessage = UiSchema.TaggedEnum({
  Arrived: { visit: VisitSchema, leftPage: Schema.Boolean },
});

const ShellInside = Html.component({
  name: "Shell",
  props: Schema.Struct({
    book: Book,
    route: AppRoute,
    arrival: ArrivalSchema,
    boot: BootSchema,
  }),
  model: Schema.Null,
  message: ShellMessage,
}).make({
  init: () => null,
  onPropsChange: (props, previous) =>
    props.arrival === previous.arrival
      ? undefined
      : ShellMessage.Arrived({
          visit: props.arrival.visit,
          leftPage: props.route._tag !== previous.route._tag,
        }),
  update: ($, { leftPage, visit }) => {
    const seen = $.send(Trail, TrailMessage.Visited({ visit }));

    return leftPage ? seen.send(Pane, PaneMessage.LeftPage()) : seen;
  },
  view: (h) => {
    const { arrival, boot, route } = h.props;

    return h.div.class("contents").children(
      Frame(h, {
        props: {
          route,
          arrival,
          initialFolded: boot.sidebarFolded,
          initialPaneWidth: boot.paneWidth,
          initialWindowWidth: boot.windowWidth,
        },
        slots: { page: pageAt(h, route) },
      }),
      Launcher(h, {
        props: { initialRecent: boot.launcherRecent },
        fallback: () => h.div.attr("hidden", ""),
      }),
    );
  },
});

interface ShellProps {
  readonly book: Book;
  readonly arrival: Arrival;
}

export const Shell = ShellInside.pipe(
  Component.provide([
    { provider: OpenBook, props: ({ book }: ShellProps) => ({ book }) },
    { provider: Connection, props: ({ book }: ShellProps) => ({ book: book.id }) },
    { provider: Trail, props: ({ arrival }: ShellProps) => ({ start: arrival.visit }) },
    Overlays,
    Pane,
  ]),
);
