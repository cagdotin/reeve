import { Option, Schema } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { SavePreference } from "#preferences/services/SavePreference";
import { Screen } from "#shell/components/Screen";
import { SlotOutlet } from "#shell/services/FrameSlots";
import {
  clampWidth,
  dockMode,
  HANDLE,
  PANE_DEFAULT,
  PANE_MIN,
  roomFor,
  savedPaneWidth,
  widthAfterKey,
} from "../dock.ts";
import { TendPane } from "../services/TendPane.ts";
import { Pane, PaneMessage } from "./Pane.ts";
import { PanePrompt } from "./PanePrompt.ts";

const PLACES = {
  docked: "flex shrink-0",
  overlay:
    "absolute inset-y-2 right-2 z-40 flex w-[min(28rem,calc(100%-1rem))] [&_section[data-mode]]:shadow-lg/10",
  screen: "fixed inset-0 z-50 flex bg-background pt-[var(--window-safe-top)]",
};

const PaneDockMessage = UiSchema.TaggedEnum({
  Measured: { width: Schema.Finite },
  PressedHandle: { x: Schema.Finite },
  DraggedHandle: { x: Schema.Finite },
  ReleasedHandle: {},
  ResetHandle: {},
  PressedHandleKey: { width: Schema.Finite },
  PressedScrim: {},
});

export const PaneDock = Html.component({
  name: "PaneDock",
  props: Schema.Struct({
    initialHostWidth: Schema.Finite,
    initialWidth: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    hostWidth: Schema.Finite,
    width: Schema.Finite,
    drag: Schema.NullOr(Schema.Struct({ x: Schema.Finite, width: Schema.Finite })),
  }),
  message: PaneDockMessage,
  reads: { pane: Pane, screen: Screen },
  slots: ["page"],
}).make({
  init: ($) => ({
    hostWidth: $.props.initialHostWidth,
    width: Option.getOrElse(savedPaneWidth($.props.initialWidth), () => PANE_DEFAULT),
    drag: null,
  }),
  update: ($, message) => {
    const room = roomFor($.model.hostWidth);
    const shown = Math.min($.model.width, room);
    const resize = (next: number) => {
      const width = clampWidth(next, room);
      return $.evolve({ width }).run(
        SavePreference.make({ name: "paneWidth", value: String(width) }),
      );
    };

    return PaneDockMessage.match(message, {
      Measured: ({ width }) => $.evolve({ hostWidth: width }),
      PressedHandle: ({ x }) => $.evolve({ drag: { x, width: shown } }),
      DraggedHandle: ({ x }) =>
        $.model.drag === null ? $.model : resize($.model.drag.width + $.model.drag.x - x),
      ReleasedHandle: () => $.evolve({ drag: null }),
      ResetHandle: () => resize(PANE_DEFAULT),
      PressedHandleKey: ({ width }) => resize(width),
      PressedScrim: () => $.send(Pane, PaneMessage.RequestedClose()),
    });
  },
  view: (h, model) => {
    const { open, opened } = h.reads.pane;
    const room = roomFor(model.hostWidth);
    const mode = dockMode(h.reads.screen.phone, room);
    const docked = mode === "docked";
    const shown = Math.min(model.width, room);
    const covering = open && !docked;
    const dragging = model.drag !== null;
    const handle = h.div
      .key("handle")
      .class(
        "group/handle relative flex w-2 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none before:absolute before:inset-y-0 before:-inset-x-1",
      )
      .attrs({
        "data-slot": "pane-handle",
        role: "separator",
        tabindex: open ? "0" : "-1",
        "aria-label": "Resize panel",
        "aria-orientation": "vertical",
        "aria-valuemin": String(PANE_MIN),
        "aria-valuemax": String(Math.round(room)),
        "aria-valuenow": String(Math.round(shown)),
      })
      .on("dblclick", PaneDockMessage.ResetHandle())
      .on("pointerdown", ({ x }) => PaneDockMessage.PressedHandle({ x }), {
        capturePointer: true,
      })
      .on("pointermove", ({ x }) => (dragging ? PaneDockMessage.DraggedHandle({ x }) : undefined))
      .on("pointerup", PaneDockMessage.ReleasedHandle())
      .on("pointercancel", PaneDockMessage.ReleasedHandle())
      .on(
        "keydown",
        ({ key, shift }) => {
          const width = widthAfterKey(key, { shift, width: shown });
          return width === undefined ? undefined : PaneDockMessage.PressedHandleKey({ width });
        },
        { preventDefault: true },
      )
      .children(
        h.span.class(
          cn(
            "h-8 w-1 rounded-full bg-muted-foreground/24 transition-[height,background-color] group-hover/handle:bg-muted-foreground/48 group-focus-visible/handle:bg-ring",
            dragging && "h-14 bg-info",
          ),
        ),
      );

    return h.div
      .class(
        cn(
          "relative flex min-h-0 min-w-0 flex-1 md:pe-2",
          dragging && "cursor-col-resize select-none",
        ),
      )
      .attr("data-slot", "pane-dock")
      .onMount(
        HtmlMount.Size().pipe(
          Mount.map(({ width }) => PaneDockMessage.Measured({ width: Math.round(width) })),
        ),
      )
      .children(
        h.div
          .key("page")
          .class("flex min-h-0 min-w-0 flex-1")
          .attrs({ "data-slot": "pane-page", inert: covering ? "" : undefined })
          .children(h.slots.page),
        h.div
          .key("dock")
          .attrs({ "data-slot": "pane-place", "data-mode": mode })
          .class(cn(PLACES[mode], !open && (docked ? "hidden" : "pointer-events-none invisible")))
          .style(docked ? { width: `${shown + HANDLE}px` } : {})
          .children(
            docked ? handle : null,
            h.div
              .key("holder")
              .class(cn("flex min-w-0 flex-1", docked && "animate-enter-end"))
              .children(
                h.section
                  .class(
                    "relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background md:rounded-2xl md:border md:shadow-xs",
                  )
                  .attrs({
                    "aria-label": "Panel",
                    "data-mode": mode,
                    "data-slot": "pane",
                  })
                  .onMount(TendPane({ opened, open, covering }))
                  .children(SlotOutlet(h, "pane").class("flex min-h-0 flex-1 flex-col")),
              ),
          ),
        mode === "overlay"
          ? h.div
              .key("scrim")
              .class(
                cn(
                  "absolute inset-0 z-30 bg-black/24 transition-opacity duration-200",
                  open ? "opacity-100" : "pointer-events-none opacity-0",
                ),
              )
              .attr("aria-hidden", "true")
              .on("click", PaneDockMessage.PressedScrim())
          : null,
        PanePrompt(h, {}),
      );
  },
});
