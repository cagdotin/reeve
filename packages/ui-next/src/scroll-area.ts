import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";

export interface ScrollAreaLook {
  readonly class?: string;
  readonly fade?: boolean;
  readonly contain?: boolean;
}

export const ScrollArea = <M>(
  h: Html.H<M>,
  { class: className, contain = false, fade = false }: ScrollAreaLook = {},
) =>
  h.div
    .class(
      cn(
        "isolate size-full max-h-[inherit] min-h-0 overflow-auto rounded-[inherit] no-scrollbar outline-none",
        contain && "overscroll-contain",
        fade && "scroll-fade-y [--scroll-fade-size:1.5rem]",
        className,
      ),
    )
    .attr("data-slot", "scroll-area-viewport");
