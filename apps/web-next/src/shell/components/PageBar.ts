import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Search } from "@reeve/ui-next/icons";
import { AppRoute } from "#routes";
import { destinationOf, DESTINATIONS } from "../nav.ts";
import { pathOf } from "../place.ts";
import { destinationHref } from "../trail.ts";
import { Overlays, OverlaysMessage } from "./Overlays.ts";
import { Trail } from "./Trail.ts";

const ITEM =
  "flex size-9 items-center justify-center rounded-lg outline-none transition-colors duration-150 ease-fey focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-[18px]";

const PageBarMessage = UiSchema.TaggedEnum({ ClickedSearch: {} });

export const PageBar = Html.component({
  name: "PageBar",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: PageBarMessage,
  reads: { trail: Trail },
}).make({
  init: () => null,
  update: ($) => $.send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "launcher" })),
  view: (h) => {
    const here = destinationOf(pathOf(h.props.route));

    return h.nav
      .class(
        "flex w-full shrink-0 flex-row items-center justify-around border-t px-1 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]",
      )
      .attr("aria-label", "Pages")
      .children(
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
        h.button
          .class(cn(ITEM, "cursor-pointer text-muted-foreground"))
          .attrs({ type: "button", "aria-label": "Search" })
          .on("click", PageBarMessage.ClickedSearch())
          .children(Icon(h, Search)),
      );
  },
});
