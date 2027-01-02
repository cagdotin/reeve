import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "../cn.ts";
import { Swatch } from "./parts.ts";
import { CHROME, seriesColor } from "./theme.ts";

const share = (value: number, most: number) => `${most <= 0 ? 0 : (value / most) * 100}%`;

export const BAR_ROW =
  "h-7 w-full cursor-pointer items-center gap-2 rounded-md px-1.5 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

export const BarTrack = <M>(
  h: Html.H<M>,
  options: {
    readonly value: number;
    readonly most: number;
    readonly color?: string;
    readonly tick?: number;
    readonly faded?: boolean;
  },
) => {
  const { value, most, color = CHROME.tick, tick = 0, faded = false } = options;
  return h.span.class("relative flex h-full items-center border-s").children(
    h.span
      .class(cn("h-2.5 min-w-0.5 rounded-e-sm", faded && "opacity-50"))
      .style({ width: share(value, most), backgroundColor: color }),
    tick > 0
      ? h.span
          .class("absolute h-3.5 w-0.5 rounded-full bg-muted-foreground/50")
          .attr("aria-hidden", "true")
          .style({ left: share(tick, most) })
      : null,
  );
};

interface CalendarDay {
  readonly key: string;
  readonly number: string;
  readonly weekday: string;
  readonly title: string;
  readonly inMonth: boolean;
  readonly income: number;
  readonly expense: number;
}

interface CalendarMonthOptions<M> {
  readonly title: string;
  readonly income: string;
  readonly expense: string;
  readonly days: readonly CalendarDay[];
  readonly compact?: boolean;
  readonly onPick?: (day: string) => M;
}

const LEAST = 4;

const dayShare = (size: number) => `${size > 0 ? Math.max(size, LEAST) : 0}%`;

export const CalendarMonth = <M>(h: Html.H<M>, options: CalendarMonthOptions<M>) => {
  const { title, income, expense, days, compact = false, onPick } = options;
  const total = (color: string, text: string) =>
    h.span
      .class("flex items-center gap-1")
      .children(Swatch(h, { color, class: "size-2 rounded-[2px]" }), text);
  const strip = (color: string, size: number) =>
    h.span.class("h-1 rounded-r-[2px]").style({ width: dayShare(size), backgroundColor: color });
  const bodyOf = (day: CalendarDay): View.Children<M, never> => [
    h.span.class(cn("leading-none", compact ? "text-[9px]" : "text-[11px]")).children(day.number),
    h.span
      .class("mt-auto grid gap-px")
      .children(strip(seriesColor(0), day.income), strip(CHROME.out, day.expense)),
  ];

  return h.div.class("grid min-w-0 content-start gap-1.5").children(
    h.div
      .class("flex items-baseline justify-between gap-2")
      .children(
        h.span.class(cn("font-medium", compact ? "text-xs" : "text-sm")).children(title),
        compact
          ? null
          : h.span
              .class("flex gap-3 text-xs tabular-nums")
              .children(total(seriesColor(0), income), total(CHROME.out, expense)),
      ),
    h.div.class("grid grid-cols-7 gap-px text-[10px] text-muted-foreground").children(
      days
        .slice(0, 7)
        .map((day) => h.span.key(`weekday-${day.key}`).class("text-center").children(day.weekday)),
      days.map((day) => {
        const look = cn(
          "flex flex-col rounded-[3px] p-0.5 text-left",
          compact ? "h-7" : "h-12",
          day.inMonth ? "bg-muted/60 text-foreground" : "invisible",
        );

        return onPick !== undefined && day.inMonth
          ? h.button
              .key(day.key)
              .class(cn(look, "cursor-pointer hover:bg-accent"))
              .attrs({ type: "button", title: day.title })
              .on("click", onPick(day.key))
              .children(bodyOf(day))
          : h.span.key(day.key).class(look).attr("title", day.title).children(bodyOf(day));
      }),
    ),
  );
};
