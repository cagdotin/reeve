import type { Html } from "effect/ui/html";
import type { Frame, Script } from "#demos/script";

const USUAL = [38, 52, 44, 66, 58, 74, 88];

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

const WEEKS = 9;

const SWING = 5;

const DOLLARS_PER_BAR = 3.1;

export const barsAt = (week: number) =>
  week === 0
    ? USUAL
    : USUAL.map((bar, day) => {
        const swing = (((week * 7 + day * 11) % WEEKS) - 3) * SWING;

        return Math.max(18, Math.min(100, bar + swing));
      });

export const insightsScript: Script = {
  waits: Array.from({ length: WEEKS }, () => 1100),
  start: () => 1,
  stop: () => 0,
};

export const Insights = <M>(h: Html.H<M>, { step }: Frame) => {
  const bars = barsAt(step);
  const total = Math.round(bars.reduce((sum, bar) => sum + bar, 0) * DOLLARS_PER_BAR);

  return h.div.class("flex h-full flex-col p-4 sm:p-5").children(
    h.div
      .class("flex items-baseline justify-between")
      .children(
        h.span.class("text-[0.625rem] text-muted-foreground").children("Spent this week"),
        h.span
          .class("font-semibold text-sm tabular-nums")
          .children(`$${total.toLocaleString("en-US")}`),
      ),
    h.div.class("mt-3 flex flex-1 items-end gap-1.5").children(
      bars.map((bar, day) =>
        h.div
          .key(String(day))
          .class("flex h-full flex-1 flex-col items-center justify-end gap-1.5")
          .children(
            h.div
              .class(
                "h-full w-full transition-[clip-path] duration-400 ease-glide",
                day === bars.length - 1
                  ? "bg-emerald-500"
                  : "bg-[color-mix(in_srgb,var(--foreground)_12%,var(--card))]",
              )
              .style({ clipPath: `inset(${100 - bar}% 0% 0% 0% round 6px)` }),
            h.span.class("text-[0.5625rem] text-muted-foreground").children(DAYS[day]),
          ),
      ),
    ),
  );
};
