import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, Pressable } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import type { IconData } from "@reeve/ui/icon";
import { ChevronLeft, Search } from "@reeve/ui/icons";
import { Kbd } from "@reeve/ui/kbd";
import { ScrollArea } from "@reeve/ui/scroll-area";
import { Tooltip } from "@reeve/ui/tooltip";
import { BookMenu } from "#books/components/BookMenu";
import { HostFeatures } from "#host/components/HostFeatures";
import { AskHost } from "#host/services/AskHost";
import { searchHotkey } from "#keys/keys";
import { returnToApp } from "#navigation";
import { AppRoute } from "#routes";
import { Theme } from "#theme/components/Theme";
import { destinationOf, DESTINATIONS, STEWARD } from "../nav.ts";
import { pathOf } from "../place.ts";
import { SlotOutlet } from "../services/FrameSlots.ts";
import { destinationHref } from "../trail.ts";
import { FootBar } from "./FootBar.ts";
import { Overlays, OverlaysMessage } from "./Overlays.ts";
import { Trail } from "./Trail.ts";

const PAGES = DESTINATIONS.filter(({ sidebar }) => sidebar !== true);

const ROW_STEP_REM = 2.125;

const ROW =
  "group/row relative flex h-8 w-full items-center gap-2.5 overflow-hidden rounded-lg px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

const QUIET = "cursor-pointer text-muted-foreground hover:bg-accent hover:text-foreground";

interface RowOptions {
  readonly icon: IconData;
  readonly label: string;
  readonly hotkey?: string;
  readonly collapsed: boolean;
}

const rowBody = <M>(h: Html.H<M>, { collapsed, hotkey, icon, label }: RowOptions) => [
  Icon(h, icon, "relative size-4 shrink-0"),
  h.span
    .class(
      cn(
        "relative min-w-0 flex-1 truncate font-medium transition-opacity duration-200",
        collapsed && "opacity-0",
      ),
    )
    .children(label),
  hotkey === undefined
    ? null
    : Kbd(
        h,
        cn(
          "relative uppercase opacity-0 transition-opacity group-hover/row:opacity-100",
          collapsed && "invisible",
        ),
      ).children(hotkey),
];

const SidebarMessage = UiSchema.TaggedEnum({
  ClickedBack: {},
  ClickedSteward: {},
  ClickedSearch: {},
  ClickedToggle: {},
});

export const SidebarEvents = UiSchema.TaggedEnum({ ToggledSidebar: {} });

export const Sidebar = Html.component({
  name: "Sidebar",
  props: Schema.Struct({
    route: AppRoute,
    collapsed: Schema.Boolean,
    layered: Schema.Boolean,
  }),
  model: Schema.Null,
  message: SidebarMessage,
  events: SidebarEvents,
  reads: { host: HostFeatures, theme: Theme, trail: Trail },
}).make({
  init: () => null,
  update: {
    ClickedBack: ($) => $.run(returnToApp($.reads.trail)),
    ClickedSearch: ($) =>
      $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "launcher" })),
    ClickedToggle: ($) => $.emit(SidebarEvents.ToggledSidebar()),
    ClickedSteward: ($) => $.run(AskHost.make({ text: null })),
  },
  view: (h) => {
    const { collapsed, layered, route } = h.props;
    const { steward } = h.reads.host;
    const quiet = h.reads.theme.shell === "quiet";
    const foot = quiet
      ? FootBar(h, {
          props: { place: collapsed ? "rail" : "sidebar", layered },
          onEmit: { ToggledSidebar: () => SidebarMessage.ClickedToggle() },
        })
      : null;
    const here = destinationOf(pathOf(route));
    const docs = here?.id === "docs";
    const active = PAGES.findIndex(({ id }) => id === here?.id);
    if (layered) {
      return h.aside
        .key("layer")
        .class(
          cn(
            "flex shrink-0 flex-col overflow-hidden transition-[width] duration-200 ease-fey",
            collapsed ? "w-2" : "w-(--sidebar-width)",
          ),
        )
        .attrs({ "aria-label": "Sidebar", "data-slot": "sidebar" })
        .children(
          h.div
            .class(
              cn(
                "flex min-h-0 w-(--sidebar-width) flex-1 flex-col transition-[visibility] duration-200",
                collapsed && "invisible",
              ),
            )
            .children(
              docs
                ? null
                : h.div
                    .class("px-(--sidebar-inset) pt-0.5 pb-2")
                    .children(
                      Button(h, { variant: "ghost", class: "w-full justify-start" })
                        .on("click", SidebarMessage.ClickedBack())
                        .children(Icon(h, ChevronLeft), "Back to app"),
                    ),
              SlotOutlet(h, "layer").class(cn("flex min-h-0 flex-1 flex-col", docs && "pt-0.5")),
              foot,
            ),
        );
    }

    return h.aside
      .key("pages")
      .class(
        cn(
          "flex shrink-0 flex-col overflow-hidden whitespace-nowrap transition-[width] duration-200 ease-fey",
          collapsed ? "w-14" : "w-(--sidebar-width)",
        ),
      )
      .attrs({
        "aria-label": "Sidebar",
        "data-slot": "sidebar",
        "data-collapsed": collapsed ? "" : undefined,
      })
      .children(
        h.div
          .class("px-(--sidebar-inset) pt-0.5 pb-2")
          .children(BookMenu(h, { props: { collapsed } })),
        h.nav
          .class("flex min-h-0 flex-1 flex-col")
          .attr("aria-label", "Pages")
          .children(
            ScrollArea(h, { class: "min-h-0 flex-1", fade: true }).children(
              h.div.class("relative flex flex-col gap-0.5 px-(--sidebar-inset)").children(
                quiet
                  ? Tooltip(h, {
                      key: "search",
                      text: "Search",
                      hotkey: searchHotkey(h.reads.host.searchKey),
                      side: "right",
                      sideOffset: 10,
                      disabled: !collapsed,
                      view: (trigger) =>
                        trigger(
                          Pressable(h, "bare", cn(ROW, QUIET))
                            .attrs({
                              "aria-label": "Search and commands",
                              "data-slot": "sidebar-row",
                            })
                            .on("click", SidebarMessage.ClickedSearch()),
                        ).children(rowBody(h, { icon: Search, label: "Search", collapsed })),
                    })
                  : null,
                active === -1
                  ? null
                  : h.span
                      .key("pill")
                      .class(
                        "absolute inset-x-(--sidebar-inset) top-0 h-8 rounded-lg bg-background transition-transform duration-260 ease-[cubic-bezier(0.34,1.2,0.64,1)] motion-reduce:transition-none dark:bg-accent",
                      )
                      .attrs({ "aria-hidden": "true", "data-slot": "sidebar-pill" })
                      .style({ transform: `translateY(${active * ROW_STEP_REM}rem)` }),
                PAGES.map((destination, index) =>
                  Tooltip(h, {
                    key: destination.id,
                    text: destination.label,
                    hotkey: destination.hotkey,
                    side: "right",
                    sideOffset: 10,
                    disabled: !collapsed,
                    view: (trigger) =>
                      trigger(
                        h.a.class(cn(ROW, index === active ? "text-foreground" : QUIET)).attrs({
                          "data-slot": "sidebar-row",
                          href: destinationHref(h.reads.trail, destination),
                          "aria-label": destination.label,
                          "aria-current": index === active ? "page" : undefined,
                          draggable: "false",
                        }),
                      ).children(rowBody(h, { ...destination, collapsed })),
                  }),
                ),
                steward
                  ? Tooltip(h, {
                      key: "steward",
                      text: STEWARD.label,
                      side: "right",
                      sideOffset: 10,
                      disabled: !collapsed,
                      view: (trigger) =>
                        trigger(
                          Pressable(h, "bare", cn(ROW, QUIET))
                            .attrs({ "aria-label": STEWARD.label, "data-slot": "sidebar-row" })
                            .on("click", SidebarMessage.ClickedSteward()),
                        ).children(rowBody(h, { ...STEWARD, collapsed })),
                    })
                  : null,
              ),
            ),
          ),
        foot,
      );
  },
});
