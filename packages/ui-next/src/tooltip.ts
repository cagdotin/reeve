import { Predicate, Schema } from "effect";
import type { Component, View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Tooltip as KitTooltip, TooltipAlign, TooltipSide } from "effect/ui/kit";
import { cn } from "./cn.ts";
import { Kbd } from "./kbd.ts";
import { FADE, layerClass } from "./layer.ts";

const HOVER_DELAY = 400;

const TooltipStateMessage = UiSchema.TaggedEnum({ RequestedOpen: {}, RequestedClose: {} });

const TooltipState = Html.component({
  name: "TooltipState",
  props: Schema.Struct({
    side: TooltipSide,
    align: TooltipAlign,
    sideOffset: Schema.Finite,
    disabled: Schema.Boolean,
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: TooltipStateMessage,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
  },
  parts: (p, model) =>
    p.child(KitTooltip, {
      props: { ...p.props, open: model.open && !p.props.disabled, delay: HOVER_DELAY },
      onEmit: {
        RequestedOpen: () => TooltipStateMessage.RequestedOpen(),
        RequestedClose: () => TooltipStateMessage.RequestedClose(),
      },
      parts: (tooltip) => tooltip,
    }),
});

type TooltipParts = Component.Headless.Parts<typeof TooltipState>;

export interface TooltipOptions<M, R> {
  readonly key: string;
  readonly text: string | readonly string[];
  readonly list?: boolean;
  readonly hotkey?: string | undefined;
  readonly side?: TooltipSide;
  readonly align?: TooltipAlign;
  readonly sideOffset?: number;
  readonly disabled?: boolean;
  readonly class?: string;
  readonly view: (trigger: TooltipParts["trigger"]) => View.Content<M, R>;
}

const lines = <M>(h: Html.H<M>, text: string | readonly string[], list: boolean) => {
  if (Predicate.isString(text)) {
    return text;
  }

  return list
    ? h.ul
        .class("grid gap-1 py-0.5 text-xs")
        .children(text.map((line) => h.li.key(line).children(line)))
    : h.div.children(text.map((line) => h.p.key(line).children(line)));
};

export const Tooltip = <M, R>(h: Html.H<M>, options: TooltipOptions<M, R>) =>
  TooltipState(h, {
    key: options.key,
    props: {
      side: options.side ?? "top",
      align: options.align ?? "center",
      sideOffset: options.sideOffset ?? 4,
      disabled: options.disabled === true,
    },
    view: (tooltip) =>
      h.div.class("contents").children(
        options.view(tooltip.trigger),
        tooltip
          .positioner(h.div.class(layerClass()))
          .attr("data-slot", "tooltip-positioner")
          .children(
            tooltip
              .popup(
                h.div.class(
                  cn(
                    "relative flex origin-(--transform-origin) text-balance rounded-md border bg-popover not-dark:bg-clip-padding px-2 py-1 text-popover-foreground text-xs shadow-md/5 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
                    FADE,
                    options.class,
                  ),
                ),
              )
              .attr("data-slot", "tooltip-popup")
              .children(
                options.hotkey === undefined
                  ? lines(h, options.text, options.list === true)
                  : h.span
                      .class("flex items-center gap-2")
                      .children(
                        lines(h, options.text, options.list === true),
                        Kbd(h, "uppercase").children(options.hotkey),
                      ),
              ),
          ),
      ),
  });
