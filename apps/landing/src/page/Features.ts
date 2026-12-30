import { Icon } from "@reeve/ui-next/icon";
import type { Html } from "effect/ui/html";
import { ArrowRight } from "lucide";
import { TILES } from "#demos/tiles";
import { Section, SplitHeading } from "#page/heading";
import { IslandSlot } from "#page/island-slot";

const STAGGER_MS = 40;

export const Features = <M>(h: Html.H<M>) =>
  Section(h).children(
    SplitHeading(h, {
      eyebrow: "Features",
      title: "Everything a budget needs, then some.",
      description:
        "Bank sync, rules, schedules, targets and reports, in an app that does the busywork for you.",
      aside: h.span
        .class(
          "mt-1 hidden items-center gap-1 text-foreground/70 text-xs md:flex md:justify-end [@media(hover:none)]:hidden",
        )
        .children("Hover a tile to see it work ", Icon(h, ArrowRight, "size-3")),
    }),
    h.div.class("mt-10 grid gap-3 sm:grid-cols-2 md:grid-cols-6 md:gap-4").children(
      TILES.map((name, index) =>
        IslandSlot(h, name, index === 0 ? "sm:col-span-2 md:col-span-4" : "md:col-span-2")
          .key(name)
          .class("waiting:opacity-0 shown:animate-rise")
          .attr("data-reveal", "0.3")
          .style({
            "--delay": `${index * STAGGER_MS}ms`,
            "--rise": "12px",
            "--rise-time": "0.5s",
          }),
      ),
    ),
  );
