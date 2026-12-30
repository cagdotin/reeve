import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";

const TICKS = Array.from({ length: 16 }, (_, tick) => tick);

export interface MeterOptions {
  readonly percent: number;
  readonly over: boolean;
  readonly class?: string;
}

export const Meter = <M>(h: Html.H<M>, { class: className, over, percent }: MeterOptions) => {
  const filled = Math.round((Math.min(100, Math.max(0, percent)) / 100) * TICKS.length);
  const tone = over ? "bg-destructive" : "bg-success";

  return h.span
    .class(cn("flex h-3 items-stretch gap-[1.5px]", className))
    .attr("aria-hidden", "true")
    .children(
      TICKS.map((tick) =>
        h.span
          .key(String(tick))
          .class(cn("w-[1.5px] rounded-full", tick >= filled ? "bg-foreground/14" : tone)),
      ),
    );
};
