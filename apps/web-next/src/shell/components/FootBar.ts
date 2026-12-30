import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { CircleQuestionMark } from "@reeve/ui-next/icons";
import { Tooltip } from "@reeve/ui-next/tooltip";
import { ConnectionStatus } from "#connection/components/ConnectionStatus";
import { DESTINATIONS } from "../nav.ts";
import { Overlays, OverlaysMessage } from "./Overlays.ts";

const UTILITIES = DESTINATIONS.filter(({ id, sidebar }) => sidebar === true && id !== "settings");

const FootBarMessage = UiSchema.TaggedEnum({ ClickedShortcuts: {} });

export const FootBar = Html.component({
  name: "FootBar",
  model: Schema.Null,
  message: FootBarMessage,
}).make({
  init: () => null,
  update: ($) => $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "shortcuts" })),
  view: (h) =>
    h.footer.class("flex h-9 shrink-0 items-center justify-between px-2 select-none").children(
      h.nav
        .class("flex items-center gap-1")
        .attr("aria-label", "Utilities")
        .children(
          Tooltip(h, {
            key: "shortcuts",
            text: "Shortcuts",
            hotkey: "?",
            align: "start",
            view: (trigger) =>
              trigger(Button(h, { variant: "ghost", size: "icon-xs" }))
                .attr("aria-label", "Shortcuts")
                .on("click", FootBarMessage.ClickedShortcuts())
                .children(Icon(h, CircleQuestionMark)),
          }),
          UTILITIES.map(({ hotkey, icon, id, label, to }) =>
            Tooltip(h, {
              key: id,
              text: label,
              hotkey,
              align: "start",
              view: (trigger) =>
                trigger(ButtonLink(h, to, { variant: "ghost", size: "icon-xs" }))
                  .attr("aria-label", label)
                  .children(Icon(h, icon)),
            }),
          ),
        ),
      ConnectionStatus(h, {}),
    ),
});
