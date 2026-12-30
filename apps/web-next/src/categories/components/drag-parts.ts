import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { GripVertical } from "@reeve/ui-next/icons";
import type { DropMark } from "../drop.ts";

const GRIP =
  "absolute top-1/2 left-1 z-10 flex h-6 w-4 -translate-y-1/2 items-center justify-center rounded text-muted-foreground/70";

export interface DragHandleOptions {
  readonly name: string;
  readonly movable: boolean;
  readonly describedBy: string;
}

export const DragHandle = <M>(h: Html.H<M>, { describedBy, movable, name }: DragHandleOptions) => {
  const grip = Icon(h, GripVertical, "size-3.5 shrink-0");

  return movable
    ? h.button
        .class(
          cn(
            GRIP,
            "cursor-grab touch-none opacity-0 outline-none group-hover/row:opacity-100 max-md:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
          ),
        )
        .attrs({
          type: "button",
          "aria-label": `Move ${name}`,
          "aria-roledescription": "draggable",
          "aria-describedby": describedBy,
          "data-drag-handle": "",
        })
        .children(grip)
    : h.span.class(GRIP).children(grip);
};

export const DropLine = <M>(h: Html.H<M>, { edge }: DropMark, start: string) =>
  edge === "inside"
    ? h.div
        .key("drop-mark")
        .class(
          "pointer-events-none absolute inset-0 z-20 bg-primary/8 ring-2 ring-primary ring-inset",
        )
    : h.div
        .key("drop-mark")
        .class(
          cn(
            "pointer-events-none absolute right-0 z-20 h-0.5 bg-primary",
            edge === "before" ? "-top-px" : "-bottom-px",
          ),
        )
        .style({ left: start })
        .attr("data-slot", "drop-line");
