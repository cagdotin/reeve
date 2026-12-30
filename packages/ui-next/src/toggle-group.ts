import type { Html } from "effect/ui/html";
import { ToggleGroup as KitToggleGroup } from "effect/ui/kit";
import { cn } from "./cn.ts";

const GROUP = "flex w-fit gap-0.5 *:focus-visible:z-10 *:pointer-coarse:after:min-w-auto";

const ITEM =
  "relative inline-flex h-9 min-w-9 shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent px-[calc(--spacing(2)-1px)] font-medium text-base text-foreground outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-pressed:bg-input/64 data-pressed:text-accent-foreground sm:h-8 sm:min-w-8 sm:text-sm [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0";

export interface ToggleGroupOptions<M> {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly items: readonly { readonly value: string; readonly label: string }[];
  readonly onPick: (value: string) => M;
  readonly class?: string;
  readonly itemClass?: string;
}

export const ToggleGroup = <M>(h: Html.H<M>, options: ToggleGroupOptions<M>) =>
  KitToggleGroup(h, {
    key: options.key,
    props: { value: [options.value], items: options.items },
    onEmit: {
      Toggled: ({ value: [picked] }) => options.onPick(picked ?? options.value),
    },
    view: (group) =>
      group
        .root(
          h.div
            .class(cn(GROUP, options.class))
            .attrs({ "aria-label": options.label, "data-slot": "toggle-group" }),
        )
        .children(
          options.items.map(({ label, value }) =>
            group
              .item({
                element: h.button.class(cn(ITEM, options.itemClass)).attr("data-slot", "toggle"),
                value,
              })
              .children(label),
          ),
        ),
  });
