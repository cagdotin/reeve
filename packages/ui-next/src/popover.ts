import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import type { Component, View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Popover as KitPopover, PopoverAlign, PopoverSide } from "effect/ui/kit";
import { cn } from "./cn.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";

const PopoverStateMessage = UiSchema.TaggedEnum({ RequestedOpen: {}, RequestedClose: {} });

const PopoverState = Html.component({
  name: "PopoverState",
  props: Schema.Struct({ side: PopoverSide, align: PopoverAlign, sideOffset: Schema.Finite }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PopoverStateMessage,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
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
  readonly trigger: (trigger: PopoverParts["trigger"]) => View.Content<M, R>;
  readonly children: (popover: PopoverParts) => C;
}

export const Popover = <M, R, C extends View.Children<M>>(
  h: Html.H<M>,
  options: PopoverOptions<M, R, C>,
) =>
  PopoverState(h, {
    key: options.key,
    props: { side: options.side ?? "bottom", align: options.align ?? "center", sideOffset: 4 },
    view: (popover) =>
      h.div.class("contents").children(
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
      ),
  });
