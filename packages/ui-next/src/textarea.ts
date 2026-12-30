import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";

export interface TextAreaOptions<M> {
  readonly value: string;
  readonly onUpdate: (value: string) => M;
  readonly label: string;
  readonly placeholder?: string;
  readonly autofocus?: boolean;
  readonly rows?: number;
  readonly class?: string;
}

export const TextArea = <M>(h: Html.H<M>, options: TextAreaOptions<M>) =>
  h.span
    .class(
      cn(
        "relative inline-grid w-full rounded-lg border border-input bg-background not-dark:bg-clip-padding text-base shadow-xs/5 ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-aria-invalid:border-destructive/36 has-focus-visible:border-ring has-disabled:opacity-64 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none has-focus-visible:ring-[3px] not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] sm:text-sm dark:bg-input/32 dark:has-aria-invalid:ring-destructive/24 dark:not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        options.class,
      ),
    )
    .attr("data-slot", "textarea-control")
    .children(
      h.textarea
        .class(
          "field-sizing-content min-h-17.5 w-full rounded-[inherit] px-[calc(--spacing(3)-1px)] py-[calc(--spacing(1.5)-1px)] text-foreground outline-none placeholder:text-muted-foreground/72 max-sm:min-h-20.5",
        )
        .attrs({
          "aria-label": options.label,
          placeholder: options.placeholder,
          autofocus: options.autofocus === true ? "" : undefined,
          rows: options.rows === undefined ? undefined : String(options.rows),
          "data-slot": "textarea",
        })
        .value(options.value)
        .on("input", ({ value }) => options.onUpdate(value)),
    );
