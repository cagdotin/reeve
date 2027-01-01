import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { PanelLeft, Search } from "@reeve/ui/icons";
import { Tooltip } from "@reeve/ui/tooltip";
import { ScopeMenu } from "#accounts/components/ScopeMenu";
import { HostFeatures } from "#host/components/HostFeatures";
import { searchHotkey } from "#keys/keys";
import { AppRoute } from "#routes";
import { Theme } from "#theme/components/Theme";
import { destinationOf } from "../nav.ts";
import { pathOf } from "../place.ts";
import { SlotOutlet } from "../services/FrameSlots.ts";
import { HistoryButtons } from "./HistoryButtons.ts";
import { Lead } from "./Lead.ts";
import { Overlays, OverlaysMessage } from "./Overlays.ts";

const OPEN_WIDTH = "w-62";

const FOLDED_WIDTH = "w-[114px] windowed-mac:w-[190px]";

const TopBarMessage = UiSchema.TaggedEnum({ ClickedToggle: {}, ClickedSearch: {} });

export const TopBarEvents = UiSchema.TaggedEnum({ ToggledSidebar: {} });

export const TopBar = Html.component({
  name: "TopBar",
  props: Schema.Struct({
    route: AppRoute,
    collapsed: Schema.Boolean,
    layered: Schema.Boolean,
  }),
  model: Schema.Null,
  message: TopBarMessage,
  events: TopBarEvents,
  reads: { host: HostFeatures, theme: Theme },
}).make({
  init: () => null,
  update: {
    ClickedToggle: ($) => $.emit(TopBarEvents.ToggledSidebar()),
    ClickedSearch: ($) =>
      $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "launcher" })),
  },
  view: (h) => {
    const { collapsed, layered, route } = h.props;
    const quiet = h.reads.theme.shell === "quiet";
    const toggle = collapsed ? "Expand sidebar" : "Collapse sidebar";
    const look = { variant: "ghost", size: "icon-xs", class: "app-no-drag" } as const;
    return h.header
      .class("flex h-10 shrink-0 items-center select-none app-drag")
      .attr("data-slot", "title-bar")
      .children(
        quiet
          ? null
          : h.div
              .class(
                cn(
                  "flex items-center gap-1 pl-2 transition-[width] duration-200 ease-fey windowed-mac:pl-21",
                  collapsed ? FOLDED_WIDTH : OPEN_WIDTH,
                ),
              )
              .children(
                layered
                  ? null
                  : Tooltip(h, {
                      key: "toggle",
                      text: toggle,
                      hotkey: "⌘B",
                      view: (trigger) =>
                        trigger(Button(h, look))
                          .attrs({
                            "aria-label": toggle,
                            "aria-expanded": collapsed ? "false" : "true",
                          })
                          .on("click", TopBarMessage.ClickedToggle())
                          .children(Icon(h, PanelLeft)),
                    }),
                Tooltip(h, {
                  key: "search",
                  text: "Search",
                  hotkey: searchHotkey(h.reads.host.searchKey),
                  view: (trigger) =>
                    trigger(Button(h, look))
                      .attr("aria-label", "Search and commands")
                      .on("click", TopBarMessage.ClickedSearch())
                      .children(Icon(h, Search)),
                }),
                HistoryButtons(h, {}),
              ),
        h.div
          .class("ms-2 flex h-full min-w-0 flex-1 items-center gap-1")
          .attr("data-slot", "bar-lead")
          .children(
            Lead(h, { props: { route } }),
            SlotOutlet(h, "context")
              .class("ms-1 flex min-w-0 items-center app-no-drag empty:hidden")
              .attr("data-slot", "bar-context"),
          ),
        h.div
          .class(
            "ms-2 flex shrink-0 items-center gap-1.5 pe-2 app-no-drag [&_svg:not([popover]_*)]:size-3.5!",
          )
          .attr("data-slot", "bar-actions")
          .children(
            SlotOutlet(h, "actions").class("contents"),
            destinationOf(pathOf(route))?.scoped === true
              ? ScopeMenu(h, { props: { route } })
              : null,
          ),
      );
  },
});
