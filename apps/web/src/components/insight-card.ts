import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { surfaceClass } from "@reeve/ui/surface";

interface InsightCardOptions<M, R, C> {
  readonly key?: string;
  readonly title: string;
  readonly aside: string | View.Content<M, R>;
  readonly children: C;
}

export const InsightCard = <M, C extends View.Children<M>, R = never>(
  h: Html.H<M>,
  { aside, children, key, title }: InsightCardOptions<M, R, C>,
) =>
  h.section
    .key(key ?? title)
    .class(surfaceClass("card", "flex min-w-0 flex-col p-5 max-md:p-4"))
    .attr("aria-label", title)
    .children(
      h.header
        .class("mb-2 flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1.5")
        .children(
          h.h2.class("text-md font-semibold").children(title),
          h.span.class("text-xs text-muted-foreground tabular-nums").children(aside),
        ),
      ...children,
    );

export const InsightEmpty = <M>(h: Html.H<M>, text: string) =>
  h.p.class("px-1.5 py-2 text-sm text-muted-foreground").children(text);

export const InsightPanel = <M>(h: Html.H<M>) => h.div.class("grid gap-4");

const GRIDS = [
  "",
  "@2xl:grid-cols-2",
  "@2xl:grid-cols-2 @5xl:grid-cols-3 @2xl:@max-5xl:[&>*:last-child]:col-span-2",
];

export const InsightGrid = <M>(h: Html.H<M>, cards: 2 | 3) =>
  h.div.class(cn("grid gap-3", GRIDS[cards - 1]));
