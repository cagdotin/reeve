import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowDown, ArrowUp, GripVertical } from "@reeve/ui-next/icons";
import type { Arrangement } from "../arranging.ts";

export interface WidgetHeaderOptions<M, R> {
  readonly arrange: Arrangement | null;
  readonly label: string;
  readonly title: View.Content<M, R> | null;
  readonly menu: View.Content<M, R>;
  readonly onGrab: (at: { readonly x: number; readonly y: number }) => M;
  readonly onKey: (key: string, shift: boolean) => M | undefined;
  readonly onStep: (direction: "up" | "down") => M;
}

const HOLD = "cursor-grab touch-none active:cursor-grabbing";

export const WidgetHeader = <M, R = never>(
  h: Html.H<M> & { readonly id: (name: string) => string },
  options: WidgetHeaderOptions<M, R>,
) => {
  const { arrange, label, onGrab } = options;
  const stacked = arrange?.stacked === true;
  const dragged = arrange !== null && !stacked;
  const keysId = h.id("keys");

  const grab = ({
    button,
    x,
    y,
  }: {
    readonly button: number;
    readonly x: number;
    readonly y: number;
  }) => (button === 0 && dragged ? onGrab({ x, y }) : undefined);

  const holding = { capturePointer: true, preventDefault: true };

  const step = (direction: "up" | "down", blocked: boolean) =>
    Button(h, { size: "icon-xs", variant: "ghost", disabled: blocked })
      .attr("aria-label", `Move ${label} ${direction}`)
      .on("click", options.onStep(direction))
      .children(Icon(h, direction === "up" ? ArrowUp : ArrowDown));

  return h.div.class("relative flex h-9 shrink-0 items-center gap-1.5 ps-3.5 pe-1.5").children(
    dragged
      ? h.div
          .key("hold")
          .class(cn("absolute inset-0", HOLD))
          .attr("role", "presentation")
          .on("pointerdown", grab, holding)
      : null,
    arrange === null
      ? null
      : h.button
          .key("grip")
          .class(
            cn(
              "relative -ms-2 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
              dragged && HOLD,
            ),
          )
          .attrs({ type: "button", "aria-label": `Arrange ${label}`, "aria-describedby": keysId })
          .on("pointerdown", grab, holding)
          .on("keydown", ({ key, shift }) => options.onKey(key, shift), { preventDefault: true })
          .children(Icon(h, GripVertical, "size-3.5")),
    arrange === null
      ? null
      : h.span
          .key("keys")
          .id(keysId)
          .attr("hidden", "")
          .children(
            stacked
              ? "Arrow keys move it up or down."
              : "Arrow keys move it, Shift and the arrow keys resize it.",
          ),
    h.span
      .key("title")
      .class(
        cn(
          "min-w-0 flex-1 truncate text-[13px] font-medium",
          dragged && "pointer-events-none relative",
        ),
      )
      .children(options.title),
    stacked
      ? h.span
          .key("steps")
          .class("contents")
          .children(step("up", arrange.first), step("down", arrange.last))
      : null,
    options.menu,
  );
};
