import type { Html } from "effect/ui/html";
import { Toggle } from "effect/ui/kit";
import { cn } from "./cn.ts";
import { Icon } from "./icon.ts";
import type { IconData } from "./icon.ts";

const TOGGLE =
  "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium text-base text-foreground outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-pressed:bg-input/64 data-pressed:text-accent-foreground sm:text-sm [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0 h-9 min-w-9 px-[calc(--spacing(2)-1px)] sm:h-8 sm:min-w-8 border-transparent";

export interface IconTogglesOptions<M, V extends string> {
  readonly items: readonly {
    readonly value: V;
    readonly label: string;
    readonly icon: IconData;
  }[];
  readonly value: V;
  readonly onPick: (value: V) => M;
  readonly class?: string;
}

export const IconToggles = <M, V extends string>(h: Html.H<M>, options: IconTogglesOptions<M, V>) =>
  h.span.class(cn("flex items-center gap-0.5", options.class)).children(
    options.items.map(({ icon, label, value }) =>
      Toggle(h, {
        props: { pressed: value === options.value },
        onToggle: ({ pressed }) => (pressed ? options.onPick(value) : undefined),
      })
        .key(value)
        .class(TOGGLE)
        .attrs({ "aria-label": label, title: label, "data-slot": "toggle" })
        .children(Icon(h, icon)),
    ),
  );
