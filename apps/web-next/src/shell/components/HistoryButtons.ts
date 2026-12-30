import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronLeft, ChevronRight } from "@reeve/ui-next/icons";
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
    ClickedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
    ClickedForward: ($) => $.run(Router.Forward.make().pipe(Command.asNoop)),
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
