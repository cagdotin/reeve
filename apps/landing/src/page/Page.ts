import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Closing } from "#page/Closing";
import { Compare } from "#page/Compare";
import { Features } from "#page/Features";
import { Footer } from "#page/Footer";
import { Section } from "#page/heading";
import { Hero } from "#page/Hero";
import { IslandSlot } from "#page/island-slot";
import { Nav } from "#page/Nav";
import { Stats } from "#page/Stats";
import { StewardSection } from "#page/StewardSection";

export const Page = Html.component({
  name: "Page",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.class("min-h-dvh bg-background text-foreground").children(
      Nav(h),
      h.main.class("flex flex-col gap-32 pb-32 sm:gap-44").children(
        h.div(
          Hero(h),
          h.section
            .id("tour")
            .class("mx-auto mt-24 w-full max-w-[1296px] scroll-mt-24 px-2 sm:px-4")
            .attr("aria-label", "Tour")
            .children(IslandSlot(h, "screens", "contents")),
        ),
        StewardSection(h),
        Features(h).id("features").class("scroll-mt-24"),
        Stats(h),
        Compare(h).id("compare").class("scroll-mt-24"),
        Section(h, "scroll-mt-24")
          .id("faq")
          .children(IslandSlot(h, "faq", "contents")),
        Closing(h),
      ),
      Footer(h),
    ),
});
