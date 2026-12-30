import { ButtonLink } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import type { Html } from "effect/ui/html";
import { DOWNLOAD } from "#links";
import { GreenPanel } from "#page/GreenPanel";
import { Section } from "#page/heading";
import { BIG_BUTTON } from "#page/Hero";

export const Closing = <M>(h: Html.H<M>) =>
  Section(h).children(
    GreenPanel(h, "center", "px-6 py-20 text-center text-white sm:py-28").children(
      h.h2
        .class(
          "relative mx-auto max-w-3xl text-balance font-bold text-4xl leading-[1.04] tracking-[-0.045em] sm:text-6xl",
        )
        .children("Hand over the bookkeeping. Keep the books."),
      h.p
        .class("relative mx-auto mt-5 max-w-xl text-lg text-white/70")
        .children("Free, local-first and ready for your agents."),
      h.div.class("relative mt-10 flex justify-center").children(
        ButtonLink(h, DOWNLOAD, {
          class: cn(BIG_BUTTON, "border-white bg-white text-[#0B3A2E] hover:bg-white/90"),
        }).children("Download reeve"),
      ),
    ),
  );
