import type { Html } from "effect/ui/html";
import { ToggleGroup as KitToggleGroup } from "effect/ui/kit";

const GROUP =
  "flex w-fit *:focus-visible:z-10 dark:*:[[data-slot=separator]:has(+[data-slot=toggle]:hover)]:before:bg-input/64 dark:*:[[data-slot=separator]:has(+[data-slot=toggle][data-pressed])]:before:bg-input dark:*:[[data-slot=toggle]:hover+[data-slot=separator]]:before:bg-input/64 dark:*:[[data-slot=toggle][data-pressed]+[data-slot=separator]]:before:bg-input *:pointer-coarse:after:min-w-auto *:not-first:rounded-s-none *:not-last:rounded-e-none *:not-first:border-s-0 *:not-last:border-e-0 *:not-first:not-data-[slot=separator]:before:-start-[0.5px] *:not-last:not-data-[slot=separator]:before:-end-[0.5px] *:not-first:before:rounded-s-none *:not-last:before:rounded-e-none";

const ITEM =
  "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium text-base text-foreground outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-pressed:bg-input/64 data-pressed:text-accent-foreground sm:text-sm h-9 min-w-9 px-2.5 sm:h-8 sm:min-w-8 border-input bg-background not-dark:bg-clip-padding shadow-xs/5 not-disabled:not-active:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] dark:bg-input/32 dark:data-pressed:bg-input dark:hover:bg-input/64 dark:not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:not-disabled:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/2%)] [:disabled,:active,[data-pressed]]:shadow-none";

export interface OutlineTogglesOptions<M, V extends string> {
  readonly key: string;
  readonly label: string;
  readonly items: readonly { readonly value: V; readonly label: string }[];
  readonly value: V;
  readonly onPick: (value: V) => M;
}

export const OutlineToggles = <M, V extends string>(
  h: Html.H<M>,
  { items, key, label, onPick, value }: OutlineTogglesOptions<M, V>,
) =>
  KitToggleGroup(h, {
    key,
    props: { value: [value], items: items.map((item) => ({ value: item.value })) },
    onEmit: {
      Toggled: ({ value: [picked] }) => {
        const item = items.find((each) => each.value === picked);

        return item === undefined ? undefined : onPick(item.value);
      },
    },
    view: (group) =>
      group
        .root(h.div.class(GROUP).attrs({ "aria-label": label, "data-slot": "toggle-group" }))
        .children(
          items.map((item) =>
            group
              .item({
                element: h.button.class(ITEM).attr("data-slot", "toggle"),
                value: item.value,
              })
              .children(item.label),
          ),
        ),
  });
