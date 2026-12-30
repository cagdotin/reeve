import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";

const SURFACE = "bg-[linear-gradient(160deg,var(--card),var(--secondary))]";

const peek = <M>(h: Html.H<M>, className: string, pieces: readonly View.Content<M>[]) =>
  h.span
    .class(
      cn(
        "absolute top-5 right-0 bottom-0 left-4 overflow-hidden rounded-tl-lg border-t border-l border-foreground/10",
        className,
      ),
    )
    .attr("aria-hidden", "true")
    .children(pieces);

export const BankCardObject = <M>(h: Html.H<M>) =>
  peek(
    h,
    cn(
      SURFACE,
      "dark:bg-[linear-gradient(135deg,#2b2c33,#0d0d11_70%)] dark:shadow-[0_8px_24px_rgb(0_0_0/30%)]",
    ),
    [
      h.span.class(
        "absolute top-3 left-3 h-3.5 w-5 rounded-[3px] bg-[linear-gradient(135deg,#d8c79a,#8f7f55)]",
      ),
      h.span
        .class("absolute bottom-2 left-3 text-[10px] tracking-[0.2em] text-foreground/50")
        .children("•••• 0051"),
    ],
  );

export const BookObject = <M>(h: Html.H<M>) =>
  peek(h, cn(SURFACE, "dark:bg-[linear-gradient(160deg,#39302a,#1a1512)]"), [
    h.span.class("absolute inset-y-0 left-3 w-px bg-foreground/10"),
    h.span.class(
      "absolute top-3 left-6 h-1 w-14 rounded-full bg-foreground/25 dark:bg-[#c9a877]/60",
    ),
    h.span.class(
      "absolute top-6 left-6 h-1 w-9 rounded-full bg-foreground/12 dark:bg-[#c9a877]/30",
    ),
  ]);

const SLIDERS = [
  { top: "14px", left: "18px" },
  { top: "29px", left: "65px" },
  { top: "44px", left: "42px" },
];

export const SlidersObject = <M>(h: Html.H<M>) =>
  peek(
    h,
    SURFACE,
    SLIDERS.map(({ left, top }) =>
      h.span
        .key(top)
        .class("absolute right-0 left-3 h-px bg-foreground/14")
        .style({ top })
        .children(
          h.span
            .class("absolute -top-[3px] size-[7px] rounded-full bg-foreground/70")
            .style({ left }),
        ),
    ),
  );

export const PaletteObject = <M>(h: Html.H<M>) =>
  peek(h, "grid grid-cols-2 bg-transparent", [
    h.span.class("bg-[#0b0b0f]"),
    h.span.class("bg-white"),
  ]);

const SERVERS = ["10px", "35px"];

export const ServerObject = <M>(h: Html.H<M>) =>
  peek(
    h,
    SURFACE,
    SERVERS.map((top) =>
      h.span
        .key(top)
        .class(
          "absolute right-0 left-3 flex h-5 items-center gap-1 rounded-l-sm bg-foreground/6 ps-2",
        )
        .style({ top })
        .children(
          h.span.class("size-1 rounded-full bg-[#6dbc98]"),
          h.span.class("size-1 rounded-full bg-foreground/20"),
        ),
    ),
  );
