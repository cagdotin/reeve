import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ChevronLeft, ChevronRight } from "@reeve/ui/icons";
import { stepping } from "../stepping.ts";
import { canGoBack, canGoForward } from "../trail.ts";
import { Trail } from "./Trail.ts";

const HistoryButtonsMessage = UiSchema.TaggedEnum({ ClickedBack: {}, ClickedForward: {} });

export const HistoryButtons = Html.component({
  name: "HistoryButtons",
  model: Schema.Null,
  message: HistoryButtonsMessage,
  reads: { trail: Trail },
}).make({
  init: () => null,
  update: {
    ClickedBack: ($) => $.run(...stepping($.reads.trail, "back")),
    ClickedForward: ($) => $.run(...stepping($.reads.trail, "forward")),
  },
  view: (h) => {
    const look = { variant: "ghost", size: "icon-xs" } as const;
    return h.div.class("ms-auto flex shrink-0 items-center gap-0.5 app-no-drag").children(
      Button(h, { ...look, disabled: !canGoBack(h.reads.trail) })
        .attr("aria-label", "Go back")
        .on("click", HistoryButtonsMessage.ClickedBack())
        .children(Icon(h, ChevronLeft)),
      Button(h, { ...look, disabled: !canGoForward(h.reads.trail) })
        .attr("aria-label", "Go forward")
        .on("click", HistoryButtonsMessage.ClickedForward())
        .children(Icon(h, ChevronRight)),
    );
  },
});
