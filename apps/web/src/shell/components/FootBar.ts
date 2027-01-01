import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { CircleQuestionMark, PanelLeft } from "@reeve/ui/icons";
import { Tooltip } from "@reeve/ui/tooltip";
import { ConnectionStatus } from "#connection/components/ConnectionStatus";
import { OfferFoot } from "#host/services/OfferFoot";
import { DESTINATIONS } from "../nav.ts";
import { Overlays, OverlaysMessage } from "./Overlays.ts";

const PLACES = {
  bar: "flex h-9 shrink-0 items-center justify-between px-2 select-none",
  sidebar: "flex h-14 shrink-0 items-center gap-1 px-3 select-none",
  rail: "flex shrink-0 flex-col items-center gap-2 py-3 select-none",
};

const UTILITIES = DESTINATIONS.filter(({ sidebar }) => sidebar === true);

const IN_BAR = UTILITIES.filter(({ id }) => id !== "settings");

const FootBarMessage = UiSchema.TaggedEnum({ ClickedShortcuts: {}, ClickedToggle: {} });

export const FootBarEvents = UiSchema.TaggedEnum({ ToggledSidebar: {} });

export const FootBar = Html.component({
  name: "FootBar",
  props: Schema.Struct({
    place: Schema.Literals(["bar", "sidebar", "rail"]),
    layered: Schema.Boolean,
  }),
  model: Schema.Null,
  message: FootBarMessage,
  events: FootBarEvents,
}).make({
  init: () => null,
  update: {
    ClickedShortcuts: ($) =>
      $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "shortcuts" })),
    ClickedToggle: ($) => $.emit(FootBarEvents.ToggledSidebar()),
  },
  view: (h) => {
    const { layered, place } = h.props;
    const look = { variant: "ghost", size: "icon-xs" } as const;
    const rail = place === "rail";
    const toggle = rail ? "Expand sidebar" : "Collapse sidebar";
    return h.footer
      .class(PLACES[place])
      .attr("data-slot", place === "bar" ? undefined : "sidebar-foot")
      .children(
        place === "bar"
          ? null
          : h.div
              .key("host")
              .class(cn("flex empty:hidden", place === "rail" ? "order-last" : "me-2"))
              .onMount(OfferFoot()),
        place === "bar" || layered
          ? null
          : Tooltip(h, {
              key: "toggle",
              text: toggle,
              hotkey: "⌘B",
              side: rail ? "right" : "top",
              view: (trigger) =>
                trigger(Button(h, look))
                  .attrs({ "aria-label": toggle, "aria-expanded": rail ? "false" : "true" })
                  .on("click", FootBarMessage.ClickedToggle())
                  .children(Icon(h, PanelLeft)),
            }),
        h.nav
          .class(
            cn(
              "flex items-center gap-1",
              place === "sidebar" && "order-last",
              rail && "flex-col gap-2",
            ),
          )
          .attr("aria-label", "Utilities")
          .children(
            Tooltip(h, {
              key: "shortcuts",
              text: "Shortcuts",
              hotkey: "?",
              align: "start",
              view: (trigger) =>
                trigger(Button(h, look))
                  .attr("aria-label", "Shortcuts")
                  .on("click", FootBarMessage.ClickedShortcuts())
                  .children(Icon(h, CircleQuestionMark)),
            }),
            (place === "bar" ? IN_BAR : UTILITIES).map(({ hotkey, icon, id, label, to }) =>
              Tooltip(h, {
                key: id,
                text: label,
                hotkey,
                align: "start",
                view: (trigger) =>
                  trigger(ButtonLink(h, to, look))
                    .attr("aria-label", label)
                    .children(Icon(h, icon)),
              }),
            ),
          ),
        rail
          ? null
          : h.div
              .class(place === "bar" ? "contents" : "flex flex-1 justify-end")
              .children(ConnectionStatus(h, {})),
      );
  },
});
