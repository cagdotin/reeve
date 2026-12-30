import { ButtonLink } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import type { Html } from "effect/ui/html";
import { DOWNLOAD } from "#links";

export const BIG_BUTTON =
  "h-12 rounded-xl px-6 text-base shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(0_0_0/0.05)] sm:h-12 sm:text-base";

export const Hero = <M>(h: Html.H<M>) =>
  h.section.class("flex flex-col items-center px-4 pt-40 text-center sm:px-8 sm:pt-48").children(
    h.a
      .class(
        "flex items-center gap-2 rounded-full border bg-background py-1 ps-1 pe-3 text-sm shadow-xs/5 hover:bg-muted",
      )
      .attr("href", "#steward")
      .children(
        h.span
          .class("rounded-full bg-[#0B3A2E] px-2 py-0.5 font-medium text-white text-xs")
          .children("New"),
        "Meet the Steward, the agent inside your budget",
      ),
    h.h1
      .class(
        "mt-8 max-w-5xl text-balance font-bold text-[clamp(3rem,9vw,6rem)] leading-[0.95] tracking-[-0.055em]",
      )
      .children("The budget that keeps itself."),
    h.p
      .class("mt-6 max-w-2xl text-balance text-lg text-muted-foreground sm:text-xl")
      .children(
        "reeve is a free, AI-native budgeting app on a real double-entry ledger. Your bank syncs in, rules sort it, and your agents do the rest, all on your own computer.",
      ),
    h.div.class("mt-10 flex w-full max-w-md flex-col gap-3 sm:flex-row").children(
      ButtonLink(h, DOWNLOAD, { class: cn(BIG_BUTTON, "flex-1") }).children("Download for macOS"),
      ButtonLink(h, "#steward", {
        variant: "outline",
        class: cn(BIG_BUTTON, "flex-1"),
      }).children("See it work"),
    ),
    h.p
      .class("mt-4 text-muted-foreground text-sm")
      .children(
        h.span.class("text-foreground").children("Free and open source."),
        " No account, no cloud, no subscription.",
      ),
  );
