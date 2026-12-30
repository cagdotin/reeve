import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";

export const inputFrameClass = (className?: string) =>
  cn(
    "relative inline-flex w-full rounded-lg border border-input bg-background not-dark:bg-clip-padding text-base shadow-xs/5 ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-aria-invalid:border-destructive/36 has-focus-visible:border-ring has-autofill:bg-foreground/4 has-disabled:opacity-64 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none has-focus-visible:ring-[3px] sm:text-sm dark:bg-input/32 dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24 dark:not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
    className,
  );

const CONTROL =
  "h-8.5 w-full min-w-0 rounded-[inherit] px-[calc(--spacing(3)-1px)] text-foreground leading-8.5 outline-none [transition:background-color_5000000s_ease-in-out_0s] placeholder:text-muted-foreground/72 sm:h-7.5 sm:leading-7.5 autofill:[-webkit-text-fill-color:var(--foreground)]";

const SEARCH =
  "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none";

export const inputClass = (type?: string) => cn(CONTROL, type === "search" && SEARCH);

export const Input = <M, R = never>(
  h: Html.H<M>,
  control: View.Content<M, R>,
  className?: string,
) =>
  h.span
    .class(inputFrameClass(className))
    .attrs({ "data-size": "default", "data-slot": "input-control" })
    .children(control);

export interface TextInputOptions<M> {
  readonly value: string;
  readonly onUpdate: (value: string) => M;
  readonly label?: string;
  readonly type?: "text" | "search" | "date" | "number" | "password";
  readonly placeholder?: string | undefined;
  readonly id?: string;
  readonly inputMode?: string;
  readonly autofocus?: boolean;
  readonly disabled?: boolean;
  readonly class?: string;
}

export const TextInput = <M>(h: Html.H<M>, options: TextInputOptions<M>) =>
  Input(
    h,
    h.input
      .class(inputClass(options.type))
      .attrs({
        id: options.id,
        type: options.type ?? "text",
        placeholder: options.placeholder,
        inputmode: options.inputMode,
        autofocus: options.autofocus === true ? "" : undefined,
        "aria-label": options.label,
        "data-slot": "input",
      })
      .disabled(options.disabled === true)
      .value(options.value)
      .on("input", ({ value }) => options.onUpdate(value)),
    options.class,
  );
