import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "../cn.ts";
import type { Series } from "./series.ts";
import { CHART_COLORS } from "./theme.ts";

export type SwatchMark = "line" | "rect" | "dashed";

const SWATCHES = {
  rect: "size-2.5 rounded-[3px]",
  line: "h-0.5 w-3.5 rounded-full",
  dashed: "h-0 w-3.5 border-t-2 border-dashed",
};

export const Swatch = <M>(
  h: Html.H<M>,
  {
    color,
    mark = "rect",
    class: className,
  }: { readonly color: string; readonly mark?: SwatchMark; readonly class?: string },
) =>
  h.span
    .class(cn(CHART_COLORS, "shrink-0", SWATCHES[mark], className))
    .attr("aria-hidden", "true")
    .style(mark === "dashed" ? { borderColor: color } : { backgroundColor: color });

export const LineKey = <M>(
  h: Html.H<M>,
  { color, dash }: { readonly color: string; readonly dash?: string | undefined },
) =>
  h.svg
    .class(cn(CHART_COLORS, "shrink-0"))
    .attrs({ width: "24", height: "12", "aria-hidden": "true" })
    .children(
      h.line.attrs({
        x1: "0",
        y1: "6",
        x2: "24",
        y2: "6",
        stroke: color,
        "stroke-width": "2",
        "stroke-dasharray": dash,
      }),
    );

export interface LegendItem {
  readonly label: string;
  readonly color: string;
  readonly mark?: SwatchMark;
}

export const ChartLegend = <M>(
  h: Html.H<M>,
  { items, class: className }: { readonly items: readonly LegendItem[]; readonly class?: string },
) =>
  h.div
    .class(
      cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className),
    )
    .children(
      items.map(({ label, ...swatch }) =>
        h.span.key(label).class("flex items-center gap-1.5").children(Swatch(h, swatch), label),
      ),
    );

export interface TooltipRow {
  readonly key: string;
  readonly label: string;
  readonly text: string;
  readonly color?: string;
  readonly mark?: "line" | "rect";
}

export const TOOLTIP_CARD =
  "rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg/5";

export const TooltipCard = <M>(
  h: Html.H<M>,
  { title, rows }: { readonly title: string; readonly rows: readonly TooltipRow[] },
) =>
  h.div.class(cn(TOOLTIP_CARD, "min-w-40")).children(
    h.div.class("mb-1 font-medium text-muted-foreground").children(title),
    h.div.class("grid gap-1").children(
      rows.map(({ key, label, text, color, mark = "line" }) =>
        h.div
          .key(key)
          .class("flex items-center gap-2")
          .children(
            color === undefined
              ? null
              : Swatch(h, { color, mark, ...(mark === "line" && { class: "w-3" }) }),
            h.span.class("font-medium tabular-nums").children(text),
            h.span.class("ms-auto ps-3 text-muted-foreground").children(label),
          ),
      ),
    ),
  );

export const TooltipNote = <M>(h: Html.H<M>, text: string) =>
  h.div.class(cn(TOOLTIP_CARD, "max-w-56")).children(text);

export const seriesRows = (
  series: readonly Series[],
  index: number,
  format: (value: number) => string,
  mark: "line" | "rect" = "line",
): readonly TooltipRow[] =>
  series.flatMap((each) => {
    const value = each.kind === "range" ? null : (each.values[index] ?? null);

    if (value === null) {
      return [];
    }

    const below = each.kind === "line" && value < 0 ? each.belowZero : undefined;

    return [
      { key: each.key, label: each.label, text: format(value), color: below ?? each.color, mark },
    ];
  });

export type Tip<M, R> = (index: number) => View.Content<M, R> | null;
