import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";

export const Kbd = <M>(h: Html.H<M>, className?: string) =>
  h.kbd
    .class(
      cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded-[5px] border bg-secondary px-1 font-medium font-sans text-muted-foreground text-xs [&_svg:not([class*='size-'])]:size-3",
        className,
      ),
    )
    .attr("data-slot", "kbd");

export const KbdGroup = <M>(h: Html.H<M>, className?: string) =>
  h.kbd.class(cn("inline-flex items-center gap-1", className)).attr("data-slot", "kbd-group");
