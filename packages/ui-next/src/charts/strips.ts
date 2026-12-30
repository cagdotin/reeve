import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "../cn.ts";
import { Tooltip } from "../tooltip.ts";
import { flowPaths } from "./geometry/spark.ts";
import type { FlowStep } from "./geometry/spark.ts";
import { Swatch } from "./parts.ts";
import { CHART_COLORS, CHROME, seriesColor } from "./theme.ts";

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

export interface RankedBar<M> {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly shown: string;
  readonly spoken?: string;
  readonly previous?: number;
  readonly tooltip?: string;
  readonly active: boolean;
  readonly onPick: M;
}

export const mostOf = <M>(bars: readonly RankedBar<M>[]) =>
  Math.max(1, ...bars.flatMap((bar) => [bar.value, bar.previous ?? 0]));

export const RankedBars = <M>(h: Html.H<M>, bars: readonly RankedBar<M>[]) => {
  const most = mostOf(bars);

  return h.ol.class(cn(CHART_COLORS, "grid gap-px")).children(
    bars.map((bar) => {
      const row = h.button
        .class(
          cn(
            BAR_ROW,
            "grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto]",
            bar.active && "bg-accent",
          ),
        )
        .attrs({
          type: "button",
          "aria-pressed": bar.active ? "true" : "false",
          "aria-label": `${bar.label}, ${bar.spoken ?? bar.shown}`,
        })
        .on("click", bar.onPick);

      const inner = [
        h.span.class("truncate").children(bar.label),
        BarTrack(h, { value: bar.value, most, tick: bar.previous ?? 0 }),
        h.span.class("text-right font-medium tabular-nums").children(bar.shown),
      ];

      return h.li.key(bar.key).children(
        bar.tooltip === undefined
          ? row.children(inner)
          : Tooltip(h, {
              key: bar.key,
              text: bar.tooltip,
              view: (trigger) => trigger(row).children(inner),
            }),
      );
    }),
  );
};

export interface BarPart {
  readonly key: string;
  readonly value: number;
  readonly slot: number;
}

export interface MonthBar<M> {
  readonly key: string;
  readonly label: string;
  readonly spoken: string;
  readonly tooltip: string;
  readonly parts: readonly BarPart[];
  readonly dim: boolean;
  readonly active: boolean;
  readonly onPick: M;
}

const totalOf = (parts: readonly BarPart[]) => {
  let total = 0;

  for (const { value } of parts) {
    total += value;
  }

  return total;
};

export const MonthBars = <M>(h: Html.H<M>, bars: readonly MonthBar<M>[]) => {
  const most = Math.max(1, ...bars.map((bar) => totalOf(bar.parts)));

  return h.div.class(cn(CHART_COLORS, "flex h-32 items-end gap-1")).children(
    bars.map((bar) =>
      Tooltip(h, {
        key: bar.key,
        text: bar.tooltip,
        view: (trigger) =>
          trigger(
            h.button
              .class(
                cn(
                  "flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-end gap-0.5 rounded-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                  bar.active && "bg-accent",
                ),
              )
              .attrs({
                type: "button",
                "aria-pressed": bar.active ? "true" : "false",
                "aria-label": bar.spoken,
              })
              .on("click", bar.onPick),
          ).children(
            h.span
              .class(
                cn(
                  "flex min-h-0 flex-col-reverse gap-px overflow-hidden rounded-t-[3px]",
                  bar.dim && "opacity-35",
                ),
              )
              .style({ height: `calc((100% - 1rem) * ${totalOf(bar.parts) / most})` })
              .children(
                bar.parts.map(({ key, value, slot }) =>
                  h.span
                    .key(key)
                    .class("min-h-px")
                    .style({ flexGrow: String(value), backgroundColor: seriesColor(slot) }),
                ),
              ),
            h.span
              .class(
                "h-3.5 shrink-0 truncate text-center text-[10px] leading-3.5 text-muted-foreground",
              )
              .children(bar.label),
          ),
      }),
    ),
  );
};

export const SplitBar = <M>(h: Html.H<M>, parts: readonly BarPart[]) =>
  parts.length < 2 || parts.some((part) => part.value <= 0)
    ? null
    : h.span
        .class(cn(CHART_COLORS, "flex h-2 gap-px overflow-hidden rounded-full"))
        .attr("aria-hidden", "true")
        .children(
          parts.map(({ key, value, slot }) =>
            h.span.key(key).style({ flexGrow: String(value), backgroundColor: seriesColor(slot) }),
          ),
        );

export const FlowStrip = <M>(h: Html.H<M>, steps: readonly FlowStep[], className?: string) => {
  const { width, passing, waiting } = flowPaths(steps);

  return h.svg
    .class(
      cn(
        CHART_COLORS,
        "pointer-events-none absolute inset-x-0 top-0 h-14 w-full @max-xl:hidden",
        className,
      ),
    )
    .attrs({ "aria-hidden": "true", viewBox: `0 0 ${width} 100`, preserveAspectRatio: "none" })
    .children(
      waiting.map((path) => h.path.key(path).class("fill-muted-foreground/25").attr("d", path)),
      h.path.key("passing").attrs({ d: passing, fill: seriesColor(0), "fill-opacity": "0.22" }),
    );
};

export interface CalendarDay {
  readonly key: string;
  readonly number: string;
  readonly weekday: string;
  readonly title: string;
  readonly inMonth: boolean;
  readonly income: number;
  readonly expense: number;
}

export interface CalendarMonthOptions<M> {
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

  return h.div.class(cn(CHART_COLORS, "grid min-w-0 content-start gap-1.5")).children(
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
