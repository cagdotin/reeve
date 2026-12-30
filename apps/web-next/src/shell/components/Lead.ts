import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowLeft } from "@reeve/ui-next/icons";
import { goTo } from "#navigation";
import { AppRoute } from "#routes";
import { leadOf } from "../nav.ts";
import { pathOf } from "../place.ts";
import { SlotOutlet } from "../services/FrameSlots.ts";
import { Screen } from "./Screen.ts";
import { SectionTabs } from "./SectionTabs.ts";

const LeadMessage = UiSchema.TaggedEnum({ ClickedBack: { to: Schema.String } });

export const Lead = Html.component({
  name: "Lead",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: LeadMessage,
  reads: { screen: Screen },
}).make({
  init: () => null,
  update: ($, { to }) => $.run(goTo(to)),
  view: (h) => {
    const { route } = h.props;
    const lead = leadOf(pathOf(route));

    const tabbed =
      lead.kind === "tabs" && (lead.destination.sidebar !== true || h.reads.screen.phone);

    return h.div.class("contents").children(
      h.div
        .key("title")
        .class(
          lead.kind === "back"
            ? "flex min-w-0 items-center gap-1 app-no-drag max-md:px-2 max-md:pt-2"
            : "sr-only",
        )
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
