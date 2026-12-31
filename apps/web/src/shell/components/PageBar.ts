import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Pressable } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { ChevronLeft, Search } from "@reeve/ui/icons";
import { AppRoute } from "#routes";
import { destinationOf, DESTINATIONS } from "../nav.ts";
import { pathOf } from "../place.ts";
import { stepping } from "../stepping.ts";
import { canGoBack, destinationHref } from "../trail.ts";
import { Overlays, OverlaysMessage } from "./Overlays.ts";
import { Trail } from "./Trail.ts";

const ITEM =
  "flex size-9 items-center justify-center rounded-lg outline-none transition-colors duration-150 ease-fey focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-[18px]";

const PageBarMessage = UiSchema.TaggedEnum({ ClickedBack: {}, ClickedSearch: {} });

export const PageBar = Html.component({
  name: "PageBar",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: PageBarMessage,
  reads: { trail: Trail },
}).make({
  init: () => null,
  update: {
    ClickedBack: ($) => $.run(...stepping($.reads.trail, "back")),
    ClickedSearch: ($) =>
      $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "launcher" })),
  },
  view: (h) => {
    const here = destinationOf(pathOf(h.props.route));
    return h.nav
      .class(
        "flex w-full shrink-0 flex-row items-center justify-around border-t px-1 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]",
      )
      .attr("aria-label", "Pages")
      .children(
        Pressable(h, "bare", cn(ITEM, "text-muted-foreground disabled:opacity-40"))
          .attr("aria-label", "Go back")
          .disabled(!canGoBack(h.reads.trail))
          .on("click", PageBarMessage.ClickedBack())
          .children(Icon(h, ChevronLeft)),
        DESTINATIONS.map((destination) =>
          h.a
            .key(destination.id)
            .class(cn(ITEM, destination.id === here?.id ? "text-mark" : "text-muted-foreground"))
            .attrs({
              href: destinationHref(h.reads.trail, destination),
              "aria-label": destination.label,
              "aria-current": destination.id === here?.id ? "page" : undefined,
              draggable: "false",
            })
            .children(Icon(h, destination.icon)),
        ),
        Pressable(h, "bare", cn(ITEM, "text-muted-foreground"))
          .attrs({ "aria-label": "Search" })
          .on("click", PageBarMessage.ClickedSearch())
          .children(Icon(h, Search)),
      );
  },
});
