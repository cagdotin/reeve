import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { PreviewCard as KitPreviewCard, PreviewCardAlign } from "effect/ui/kit";
import { cn } from "./cn.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";
import { Icon } from "./icon.ts";
import { Info } from "lucide";

const PreviewCardStateMessage = UiSchema.TaggedEnum({ RequestedOpen: {}, RequestedClose: {} });

const PreviewCardState = Html.component({
  name: "PreviewCardState",
  props: Schema.Struct({ align: PreviewCardAlign }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PreviewCardStateMessage,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
  },
  parts: (p, model) =>
    p.child(KitPreviewCard, {
      props: { align: p.props.align, sideOffset: 4, open: model.open },
      onEmit: {
        RequestedOpen: () => PreviewCardStateMessage.RequestedOpen(),
        RequestedClose: () => PreviewCardStateMessage.RequestedClose(),
        Settled: constUndefined,
      },
      parts: (card) => card,
    }),
});

export interface HelpCardOptions<C> {
  readonly key: string;
  readonly label: string;
  readonly title: string;
  readonly body: readonly string[];
  readonly align?: "start" | "end";
  readonly class?: string;
  readonly cardClass?: string;
  readonly hintIcon?: boolean;
  readonly children?: C;
}

export const HelpCard = <M, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: HelpCardOptions<C>,
) =>
  PreviewCardState(h, {
    key: options.key,
    props: { align: options.align ?? "end" },
    view: (card) =>
      h.div.class("contents").children(
        card
          .trigger({
            element: h.a
              .class(
                cn(
                  "inline-flex cursor-help items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  options.class,
                ),
              )
              .attrs({ role: "button", tabindex: "0", "aria-label": options.label }),
          })
          .children(
            options.children === undefined ? null : h.span(options.children),
            options.hintIcon === false ? null : Icon(h, Info, "size-3.5"),
          ),
        card.portal(h.div)?.children(
          card.positioner(h.div.class(layerClass())).children(
            card
              .popup(
                h.div.class(
                  cn(
                    PANEL,
                    FADE,
                    "w-72 flex-col gap-2 text-balance p-4 text-[13px] text-popover-foreground",
                    options.cardClass,
                  ),
                ),
              )
              .children(
                h.p.class("font-medium").children(options.title),
                options.body.map((paragraph) =>
                  h.p.key(paragraph).class("text-muted-foreground").children(paragraph),
                ),
              ),
          ),
        ),
      ),
  });
