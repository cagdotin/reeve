import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import type { Component, View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Popover as KitPopover, PopoverAlign, PopoverSide } from "effect/ui/kit";
import { cn } from "./cn.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";
import { POPUP_ROOT } from "./return-focus.ts";

const PopoverStateMessage = UiSchema.TaggedEnum({ RequestedOpen: {}, RequestedClose: {} });

const PopoverStateEvents = UiSchema.TaggedEnum({ Closed: {} });

const PopoverState = Html.component({
  name: "PopoverState",
  props: Schema.Struct({ side: PopoverSide, align: PopoverAlign, sideOffset: Schema.Finite }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PopoverStateMessage,
  events: PopoverStateEvents,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }).emit(PopoverStateEvents.Closed()),
  },
  parts: (p, model) =>
    p.child(KitPopover, {
      props: { ...p.props, open: model.open },
      onEmit: {
        RequestedOpen: () => PopoverStateMessage.RequestedOpen(),
        RequestedClose: () => PopoverStateMessage.RequestedClose(),
        Settled: constUndefined,
      },
      parts: (popover) => popover,
    }),
});

export type PopoverParts = Component.Headless.Parts<typeof PopoverState>;

export interface PopoverOptions<M, R, C> {
  readonly key: string;
  readonly side?: PopoverSide;
  readonly align?: PopoverAlign;
  readonly class?: string;
  readonly onClose?: M;
  readonly trigger: (trigger: PopoverParts["trigger"]) => View.Content<M, R>;
  readonly children: (popover: PopoverParts) => C;
}

const drawPopover = <M, R, C extends View.Children<M>>(
  h: Html.H<M>,
  popover: PopoverParts,
  options: Pick<PopoverOptions<M, R, C>, "children" | "class" | "trigger">,
) =>
  h.div
    .class("contents")
    .attr("data-slot", POPUP_ROOT)
    .children(
      options.trigger(popover.trigger),
      popover.portal(h.div)?.children(
        popover
          .positioner(h.div.class(layerClass()))
          .attr("data-slot", "popover-positioner")
          .children(
            popover
              .popup(h.div.class(cn(PANEL, FADE, "text-popover-foreground", options.class)))
              .attr("data-slot", "popover-popup")
              .children(options.children(popover)),
          ),
      ),
    );

const placeOf = ({
  align = "center",
  side = "bottom",
}: {
  readonly align?: PopoverAlign | undefined;
  readonly side?: PopoverSide | undefined;
}) => ({ side, align, sideOffset: 4 });

export const Popover = <M, R, C extends View.Children<M>>(
  h: Html.H<M>,
  options: PopoverOptions<M, R, C>,
) =>
  PopoverState(h, {
    key: options.key,
    props: placeOf(options),
    onEmit: { Closed: () => options.onClose },
    view: (popover) => drawPopover(h, popover, options),
  });

export interface ControlledPopoverOptions<M, R, C> extends PopoverOptions<M, R, C> {
  readonly open: boolean;
  readonly onOpen: M;
  readonly onClose: M;
}

export const ControlledPopover = <M, R, C extends View.Children<M>>(
  h: Html.H<M>,
  options: ControlledPopoverOptions<M, R, C>,
) =>
  KitPopover(h, {
    key: options.key,
    props: { ...placeOf(options), open: options.open },
    onEmit: {
      RequestedOpen: () => options.onOpen,
      RequestedClose: () => options.onClose,
      Settled: constUndefined,
    },
    view: (popover) => drawPopover(h, popover, options),
  });
