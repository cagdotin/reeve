import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Icon } from "@reeve/ui/icon";
import { ChevronRight } from "@reeve/ui/icons";
import { docTabs } from "#docs/doc-tabs";
import { AppRoute } from "#routes";
import { Theme } from "#theme/components/Theme";
import { leadAt, pathOf } from "../place.ts";
import { SlotOutlet } from "../services/FrameSlots.ts";
import { Screen } from "./Screen.ts";
import { SectionTabs } from "./SectionTabs.ts";

export const OpenName = <M>(h: Html.H<M>) =>
  h.div
    .key("open")
    .class(
      "ms-1 flex min-w-0 items-center gap-2 has-[h1:empty]:invisible max-md:ms-0 max-md:min-h-9 max-md:flex-1 max-md:basis-32",
    )
    .attr("data-slot", "open-name")
    .children(
      Icon(h, ChevronRight, "size-4 shrink-0 text-muted-foreground/60 max-md:hidden"),
      SlotOutlet(h, "title").class("contents"),
    );

export const Lead = Html.component({
  name: "Lead",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { screen: Screen, theme: Theme },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route } = h.props;
    const { screen, theme } = h.reads;
    const lead = leadAt(route);
    const tabbed =
      docTabs(pathOf(route)) !== undefined ||
      (lead.kind === "tabs" && (lead.destination.sidebar !== true || screen.phone));
    const open = lead.kind === "tabs" && lead.open;
    const named = !tabbed && !screen.phone && theme.shell === "quiet";
    return h.div.class("contents").children(
      open
        ? null
        : h.div
            .key("title")
            .class(named ? "flex min-w-0 items-center" : "sr-only")
            .attr("data-slot", named ? "bar-title" : undefined)
            .children(SlotOutlet(h, "title").class("contents")),
      tabbed ? SectionTabs(h, { props: { route } }) : null,
      open && !screen.phone ? OpenName(h) : null,
    );
  },
});
