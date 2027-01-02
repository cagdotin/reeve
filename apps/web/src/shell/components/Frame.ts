import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ScopeMenu } from "#accounts/components/ScopeMenu";
import { ConnectionAlert } from "#connection/components/ConnectionAlert";
import { AppKeys } from "#keys/components/AppKeys";
import { PaneDock } from "#pane/components/PaneDock";
import { SavePreference } from "#preferences/services/SavePreference";
import { AppRoute } from "#routes";
import { Theme } from "#theme/components/Theme";
import { bodyClass, foldOf, layoutOf } from "../layout.ts";
import { destinationOf } from "../nav.ts";
import { ArrivalSchema, leadAt, pathOf, scrollPlace } from "../place.ts";
import { SlotOutlet } from "../services/FrameSlots.ts";
import { RememberScroll } from "../services/RememberScroll.ts";
import { DesktopSteps } from "./DesktopSteps.ts";
import { FootBar } from "./FootBar.ts";
import { Lead, OpenName } from "./Lead.ts";
import { PageBar } from "./PageBar.ts";
import { Screen } from "./Screen.ts";
import { Sidebar } from "./Sidebar.ts";
import { TopBar } from "./TopBar.ts";

const FrameMessage = UiSchema.TaggedEnum({ ToggledSidebar: {} });

export const Frame = Html.component({
  name: "Frame",
  props: Schema.Struct({
    route: AppRoute,
    arrival: ArrivalSchema,
    initialFolded: Schema.Boolean,
    initialPaneWidth: Schema.NullOr(Schema.String),
    initialWindowWidth: Schema.Finite,
  }),
  model: Schema.Struct({ folded: Schema.Boolean, docsFolded: Schema.Boolean }),
  message: FrameMessage,
  reads: { screen: Screen, theme: Theme },
  slots: ["page"],
}).make({
  init: ($) => ({ folded: $.props.initialFolded, docsFolded: false }),
  update: ($) =>
    layoutOf(pathOf($.props.route)).docs
      ? $.evolve({ docsFolded: (folded) => !folded })
      : $.evolve({ folded: (folded) => !folded }).run(
          SavePreference.make({ name: "sidebarCollapsed", value: $.model.folded ? "0" : "1" }),
        ),
  view: (h, model) => {
    const { arrival, route } = h.props;
    const { phone } = h.reads.screen;
    const quiet = h.reads.theme.shell === "quiet" && !phone;
    const destination = destinationOf(pathOf(route));
    const { bare, layered } = layoutOf(pathOf(route));
    const { collapsed, folds } = foldOf(pathOf(route), { ...model, quiet });
    const onEmit = { ToggledSidebar: () => FrameMessage.ToggledSidebar() };
    const lead = leadAt(route);
    const phoneHeader = [
      Lead(h, { props: { route } }),
      h.div
        .key("phone-header")
        .class("flex flex-wrap items-center gap-1.5 px-(--page-gutter) has-[>:not(:empty)]:pt-3")
        .children(
          lead.kind === "tabs" && lead.open ? OpenName(h) : null,
          SlotOutlet(h, "context").class("contents"),
          SlotOutlet(h, "actions").class("contents"),
          destination?.scoped === true ? ScopeMenu(h, { props: { route } }) : null,
        ),
    ];

    const page = h.div.class("flex min-h-0 min-w-0 flex-1 flex-col").children(
      h.div
        .class(
          "flex min-h-0 flex-1 flex-col overflow-hidden bg-background md:rounded-2xl md:border md:shadow-xs",
        )
        .attr("data-slot", "page-frame")
        .children(
          SlotOutlet(h, "alerts")
            .class("flex shrink-0 flex-col empty:hidden")
            .attr("data-slot", "page-alerts"),
          h.div
            .class(
              "isolate min-h-0 flex-1 overflow-auto no-scrollbar outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )
            .attr("data-slot", "scroll-area-viewport")
            .onMount(
              RememberScroll({
                entry: arrival.visit.index,
                place: scrollPlace(route),
                popped: arrival.popped,
              }),
            )
            .children(
              h.div
                .class(
                  "flex min-h-full w-full flex-col [--page-gutter:--spacing(8)] has-data-[slot=section-tabs]:[--sticky-top:2.8125rem] [--sticky-top:0px] max-md:[--page-gutter:--spacing(4)]",
                )
                .attr("data-slot", "page")
                .children(...(phone ? phoneHeader : []), ConnectionAlert(h, {}), h.slots.page),
            ),
        ),
    );

    const bar = phone ? null : TopBar(h, { props: { route, collapsed, folds }, onEmit });
    const dock = PaneDock(h, {
      props: {
        initialHostWidth: h.props.initialWindowWidth,
        initialWidth: h.props.initialPaneWidth,
      },
      slots: { page },
    });

    return h.div
      .class(
        "relative flex h-(--window-height) flex-col overflow-hidden bg-sidebar max-md:bg-background max-md:pt-[var(--window-safe-top)]",
      )
      .children(
        quiet ? null : bar,
        h.div
          .class(bodyClass(bare && !quiet))
          .children(
            phone || bare ? null : Sidebar(h, { props: { route, collapsed, layered }, onEmit }),
            quiet ? h.div.class("flex min-h-0 min-w-0 flex-1 flex-col").children(bar, dock) : dock,
            phone ? PageBar(h, { props: { route } }) : null,
          ),
        phone || quiet ? null : FootBar(h, { props: { place: "bar", layered }, onEmit }),
        DesktopSteps(h, {}),
        AppKeys(h, { props: { folds: !phone && folds }, onEmit }),
      );
  },
});
