import type { Html } from "effect/ui/html";
import { RadioGroup as KitRadioGroup } from "effect/ui/kit";
import type { View } from "effect/ui";
import { cn } from "./cn.ts";

const RADIO =
  "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border border-input bg-background not-dark:bg-clip-padding shadow-xs/5 outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-full not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/48 data-disabled:cursor-not-allowed data-disabled:opacity-64 sm:size-4 dark:not-data-checked:bg-input/32 dark:aria-invalid:ring-destructive/24 dark:not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] [[data-disabled],[data-checked],[aria-invalid]]:shadow-none";

const DOT =
  "absolute -inset-px flex size-4.5 items-center justify-center rounded-full before:size-2 before:rounded-full before:bg-primary-foreground data-unchecked:hidden data-checked:bg-primary sm:size-4 sm:before:size-1.5";

export interface RadioGroupOptions<M, C extends View.Children<M>> {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly items: readonly { readonly value: string; readonly label: string }[];
  readonly onPick: (value: string) => M;
  readonly class?: string;
  readonly children: (radio: (value: string, label?: string) => View.Content<M>) => C;
}

export const RadioGroup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: RadioGroupOptions<M, C>,
) =>
  KitRadioGroup(h, {
    key: options.key,
    props: { value: options.value, items: options.items },
    onEmit: {
      Picked: ({ value }) => options.onPick(value),
    },
    view: (group) =>
      group
        .root(
          h.div
            .class(cn("flex flex-col gap-3", options.class))
            .attrs({ "aria-label": options.label, "data-slot": "radio-group" }),
        )
        .children(
          options.children((value, label) =>
            group
              .radio({ element: h.button.class(RADIO).attr("aria-label", label), value })
              .children(group.indicator({ element: h.span.class(DOT), value })),
          ),
        ),
  });
