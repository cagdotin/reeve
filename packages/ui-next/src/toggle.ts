import type { Html } from "effect/ui/html";
import { Toggle as KitToggle } from "effect/ui/kit";
import { cn } from "./cn.ts";

const LOOK =
  "relative inline-flex h-9 min-w-9 shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent px-[calc(--spacing(2)-1px)] font-medium text-base text-foreground outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-pressed:bg-input/64 data-pressed:text-accent-foreground sm:h-8 sm:min-w-8 sm:text-sm [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0";

export interface ToggleOptions<M> {
  readonly pressed: boolean;
  readonly onToggle: (pressed: boolean) => M;
  readonly disabled?: boolean;
  readonly class?: string;
}

export const Toggle = <M>(h: Html.H<M>, options: ToggleOptions<M>) =>
  KitToggle(h, {
    props: { pressed: options.pressed, disabled: options.disabled === true },
    onToggle: ({ pressed }) => options.onToggle(pressed),
  })
    .class(cn(LOOK, options.class))
    .attr("data-slot", "toggle");
