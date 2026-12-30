import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { X } from "@reeve/ui-next/icons";
import { ScrollArea } from "@reeve/ui-next/scroll-area";
import { PageAlert } from "#shell/components/PageAlert";
import { InSlot, SlotOutlet } from "#shell/services/FrameSlots";
import { Pane, PaneMessage } from "./Pane.ts";

const PaneFrameMessage = UiSchema.TaggedEnum({ RequestedClose: {} });

export const PaneFrame = Html.component({
  name: "PaneFrame",
  props: Schema.Struct({ title: Schema.String }),
  model: Schema.Null,
  message: PaneFrameMessage,
  reads: { pane: Pane },
  slots: ["actions", "body", "footer"],
}).make({
  init: () => null,
  update: ($) => $.send(Pane, PaneMessage.RequestedClose()),
  subscriptions: () => [
    HtmlSubscription.keySequences([
      { key: "Escape", message: PaneFrameMessage.RequestedClose(), whileTyping: true },
    ]),
  ],
  view: (h) => {
    const { error, saving } = h.reads.pane;

    return InSlot(
      h,
      "pane",
      h.div
        .class("flex min-h-0 flex-1 flex-col")
        .attr("aria-busy", saving ? "true" : undefined)
        .children(
          h.header
            .class("flex h-12 shrink-0 items-center gap-2 border-b ps-4 pe-2")
            .children(
              h.h2
                .class("min-w-0 flex-1 truncate text-sm font-medium outline-none")
                .attrs({ "data-slot": "pane-title", tabindex: "-1" })
                .children(h.props.title),
              h.slots.actions,
              Button(h, { variant: "ghost", size: "icon", disabled: saving })
                .attr("aria-label", "Close panel")
                .on("click", PaneFrameMessage.RequestedClose())
                .children(Icon(h, X)),
            ),
          SlotOutlet(h, "pane-alerts")
            .class("flex shrink-0 flex-col empty:hidden")
            .attr("data-slot", "pane-alerts"),
          error === null
            ? null
            : PageAlert(h, { key: "pane-error", variant: "error", title: error, inPane: true }),
          ScrollArea(h, { class: "min-h-0 flex-1" }).children(
            h.fieldset
              .class("contents")
              .disabled(saving)
              .children(h.div.class("p-4").children(h.slots.body)),
          ),
          h.fieldset
            .class("shrink-0 border-t px-4 py-3 empty:hidden")
            .attr("data-slot", "pane-footer")
            .disabled(saving)
            .children(h.slots.footer),
        ),
    );
  },
});
