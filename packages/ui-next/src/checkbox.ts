import type { Html } from "effect/ui/html";
import { Checkbox as KitCheckbox } from "effect/ui/kit";
import { cn } from "./cn.ts";
import { Dash, Tick } from "./icon.ts";

export interface CheckboxOptions<M> {
  readonly key: string;
  readonly checked: boolean;
  readonly onToggle: (checked: boolean) => M;
  readonly label?: string;
  readonly id?: string;
  readonly disabled?: boolean;
  readonly indeterminate?: boolean;
  readonly class?: string;
  readonly data?: Readonly<Record<`data-${string}`, string>>;
}

export const Checkbox = <M>(h: Html.H<M>, options: CheckboxOptions<M>) =>
  KitCheckbox(h, {
    key: options.key,
    props: {
      checked: options.checked,
      disabled: options.disabled === true,
      indeterminate: options.indeterminate === true,
    },
    onEmit: { Toggled: ({ checked }) => options.onToggle(checked) },
    view: (checkbox) =>
      checkbox
        .root(
          h.button
            .class(
              cn(
                "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-[.25rem] border border-input bg-background not-dark:bg-clip-padding shadow-xs/5 outline-none ring-ring transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[3px] not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/48 data-disabled:cursor-not-allowed data-disabled:opacity-64 sm:size-4 dark:not-data-checked:bg-input/32 dark:aria-invalid:ring-destructive/24 dark:not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] [[data-disabled],[data-checked],[aria-invalid]]:shadow-none",
                options.class,
              ),
            )
            .attrs({
              id: options.id,
              "aria-label": options.label,
              "data-slot": "checkbox",
              ...options.data,
            }),
        )
        .children(
          checkbox
            .indicator(
              h.span.class(
                "absolute -inset-px flex items-center justify-center rounded-[.25rem] text-primary-foreground data-unchecked:hidden data-checked:bg-primary data-indeterminate:text-foreground",
              ),
            )
            ?.children(
              (options.indeterminate === true ? Dash : Tick)(h, {
                class: "size-3.5 sm:size-3",
                strokeWidth: "3",
              }),
            ),
        ),
  });
