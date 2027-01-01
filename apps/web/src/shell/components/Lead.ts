import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ArrowLeft } from "@reeve/ui/icons";
import { docTabs } from "#docs/doc-tabs";
import { goTo } from "#navigation";
import { AppRoute } from "#routes";
import { Theme } from "#theme/components/Theme";
import { leadOf } from "../nav.ts";
import { pathOf } from "../place.ts";
import { SlotOutlet } from "../services/FrameSlots.ts";
import { Screen } from "./Screen.ts";
import { SectionTabs } from "./SectionTabs.ts";

const TITLES = {
  back: "flex min-w-0 items-center gap-1 app-no-drag max-md:px-2 max-md:pt-2",
  named: "flex min-w-0 items-center",
  hidden: "sr-only",
};

const LeadMessage = UiSchema.TaggedEnum({ ClickedBack: { to: Schema.String } });

export const Lead = Html.component({
  name: "Lead",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: LeadMessage,
  reads: { screen: Screen, theme: Theme },
}).make({
  init: () => null,
  update: ($, { to }) => $.run(goTo(to)),
  view: (h) => {
    const { route } = h.props;
    const path = pathOf(route);
    const lead = leadOf(path);
    const tabbed =
      docTabs(path) !== undefined ||
      (lead.kind === "tabs" && (lead.destination.sidebar !== true || h.reads.screen.phone));
    const named =
      !tabbed && !h.reads.screen.phone && lead.kind !== "back" && h.reads.theme.shell === "quiet";
    const titled = named ? "named" : "hidden";
    return h.div.class("contents").children(
      h.div
        .key("title")
        .class(TITLES[lead.kind === "back" ? "back" : titled])
        .attr("data-slot", named ? "bar-title" : undefined)
        .children(
          lead.kind === "back"
            ? Button(h, { variant: "ghost", size: "icon" })
                .attr("aria-label", "Back")
                .on("click", LeadMessage.ClickedBack({ to: lead.to }))
                .children(Icon(h, ArrowLeft))
            : null,
          SlotOutlet(h, "title").class("contents"),
        ),
      tabbed ? SectionTabs(h, { props: { route } }) : null,
    );
  },
});
