import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowDownRight, ArrowUpRight, CircleCheck } from "@reeve/ui-next/icons";
import { signedChange } from "./insights.ts";

const TILE = "@container/tile flex min-w-0 items-end justify-between gap-3 p-3";

export interface Stat {
  readonly label: string;
  readonly value: string;
  readonly change?: number | null;
  readonly format?: (value: number) => string;
  readonly note?: string;
}

const changeNote = (change: number | null | undefined, moved: string | null) => {
  if (change === undefined) {
    return null;
  }

  return change === null ? "All time" : (moved ?? "No change");
};

const StatBody = <M>(h: Html.H<M>, { change, format, label, note, value }: Stat) => {
  const moved = change === undefined || change === null ? null : signedChange(change, format);

  return h.span
    .class("grid min-w-0 gap-0.5")
    .children(
      h.span.class("truncate text-xs text-muted-foreground").children(label),
      h.span
        .class("truncate text-xl leading-7 font-semibold tracking-[-0.01em] tabular-nums")
        .children(value),
      h.span
        .class("flex h-4 items-center gap-0.5 truncate text-xs text-muted-foreground tabular-nums")
        .children(
          moved === null
            ? null
            : Icon(h, (change ?? 0) > 0 ? ArrowUpRight : ArrowDownRight, "size-3 shrink-0"),
          note ?? changeNote(change, moved),
          note === undefined && moved !== null
            ? h.span.class("ms-1 truncate @max-[15rem]/tile:hidden").children("vs before")
            : null,
        ),
    );
};

export const StatStrip = <M>(h: Html.H<M>, columns: string) =>
  h.section
    .class(
      cn(
        "grid grid-cols-2 divide-border overflow-hidden rounded-xl border bg-card @2xl:divide-x",
        columns,
      ),
    )
    .attr("aria-label", "Summary");

export const StatTile = <M>(h: Html.H<M>, stat: Stat, title?: string) =>
  h.div.class(TILE).attr("title", title).children(StatBody(h, stat));

export interface StatButtonOptions<M> {
  readonly stat: Stat;
  readonly label: string;
  readonly title: string;
  readonly active: boolean;
  readonly disabled: boolean;
  readonly onPick: M;
}

export const StatButton = <M>(h: Html.H<M>, options: StatButtonOptions<M>) =>
  h.button
    .class(
      cn(
        TILE,
        "text-left outline-none enabled:cursor-pointer enabled:hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        options.active && "bg-accent",
      ),
    )
    .attrs({
      type: "button",
      "aria-pressed": `${options.active}`,
      "aria-label": options.label,
      title: options.title,
    })
    .disabled(options.disabled)
    .on("click", options.onPick)
    .children(StatBody(h, options.stat));

export const StatAllClear = <M>(h: Html.H<M>, checks: number) =>
  h.div
    .class("col-span-2 flex items-center gap-2 p-3 @2xl:col-span-1")
    .children(
      Icon(h, CircleCheck, "size-5 shrink-0 text-success"),
      h.span
        .class("grid min-w-0")
        .children(
          h.span.class("text-[13px] font-medium").children("All clear"),
          h.span
            .class("truncate text-xs text-muted-foreground")
            .children(`${checks} checks passed`),
        ),
    );
