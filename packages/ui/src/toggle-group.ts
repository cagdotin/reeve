import type { Html } from "effect/ui/html";
import { ToggleGroup as KitToggleGroup } from "effect/ui/kit";
import { cn } from "./cn.ts";

const GROUP = "flex w-fit gap-0.5 *:focus-visible:z-10 *:pointer-coarse:after:min-w-auto";

const ITEM =
  "relative inline-flex h-9 min-w-9 shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent px-[calc(--spacing(2)-1px)] font-medium text-base text-foreground outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-pressed:bg-input/64 data-pressed:text-accent-foreground sm:h-8 sm:min-w-8 sm:text-sm [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0";

const OUTLINE_GROUP =
  "flex w-fit *:focus-visible:z-10 dark:*:[[data-slot=separator]:has(+[data-slot=toggle]:hover)]:before:bg-input/64 dark:*:[[data-slot=separator]:has(+[data-slot=toggle][data-pressed])]:before:bg-input dark:*:[[data-slot=toggle]:hover+[data-slot=separator]]:before:bg-input/64 dark:*:[[data-slot=toggle][data-pressed]+[data-slot=separator]]:before:bg-input *:pointer-coarse:after:min-w-auto *:not-first:rounded-s-none *:not-last:rounded-e-none *:not-first:border-s-0 *:not-last:border-e-0 *:not-first:not-data-[slot=separator]:before:-start-[0.5px] *:not-last:not-data-[slot=separator]:before:-end-[0.5px] *:not-first:before:rounded-s-none *:not-last:before:rounded-e-none";

const OUTLINE_ITEM =
  "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium text-base text-foreground outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-pressed:bg-input/64 data-pressed:text-accent-foreground sm:text-sm h-9 min-w-9 px-2.5 sm:h-8 sm:min-w-8 border-input bg-background not-dark:bg-clip-padding shadow-xs/5 not-disabled:not-active:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] dark:bg-input/32 dark:data-pressed:bg-input dark:hover:bg-input/64 dark:not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:not-disabled:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/2%)] [:disabled,:active,[data-pressed]]:shadow-none";

interface TogglesOptions<M, V extends string> {
  readonly key: string;
  readonly label: string;
  readonly value: V;
  readonly items: readonly { readonly value: V; readonly label: string }[];
  readonly onPick: (value: V) => M;
}

interface ToggleGroupOptions<M, V extends string> extends TogglesOptions<M, V> {
  readonly class: string;
  readonly itemClass: string;
}

const Toggles = <M, V extends string>(h: Html.H<M>, options: ToggleGroupOptions<M, V>) =>
  KitToggleGroup(h, {
    key: options.key,
    props: {
      value: [options.value],
      items: options.items.map(({ value }) => ({ value })),
    },
    onEmit: {
      Toggled: ({ value: [picked] }) => {
        const item = options.items.find(({ value }) => value === picked);
        return item === undefined ? undefined : options.onPick(item.value);
      },
    },
    view: (group) =>
      group
        .root(
          h.div
            .class(options.class)
            .attrs({ "aria-label": options.label, "data-slot": "toggle-group" }),
        )
        .children(
          options.items.map(({ label, value }) =>
            group
              .item({
                element: h.button.class(options.itemClass).attr("data-slot", "toggle"),
                value,
              })
              .children(label),
          ),
        ),
  });

export const ToggleGroup = <M, V extends string>(h: Html.H<M>, options: ToggleGroupOptions<M, V>) =>
  Toggles(h, {
    ...options,
    class: cn(GROUP, options.class),
    itemClass: cn(ITEM, options.itemClass),
  });

export const OutlineToggles = <M, V extends string>(h: Html.H<M>, options: TogglesOptions<M, V>) =>
  Toggles(h, { ...options, class: OUTLINE_GROUP, itemClass: OUTLINE_ITEM });
