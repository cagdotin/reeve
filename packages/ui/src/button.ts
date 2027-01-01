import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";
import { Spinner } from "./spinner.ts";

const BASE =
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium text-base outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-loading:select-none data-loading:text-transparent sm:text-sm [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0";

const SIZES = {
  default: "h-9 px-[calc(--spacing(3)-1px)] sm:h-8",
  icon: "size-9 sm:size-8",
  "icon-xs":
    "size-7 sm:size-6 not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-4 sm:not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
};

const VARIANTS = {
  default:
    "not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] border-primary bg-primary text-primary-foreground shadow-primary/24 shadow-[0_1px_2px_0_rgb(0_0_0/5%)] hover:bg-primary/90 data-pressed:bg-primary/90 *:data-[slot=button-loading-indicator]:text-primary-foreground [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none",
  destructive:
    "not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] border-destructive bg-destructive text-white shadow-destructive/24 shadow-[0_1px_2px_0_rgb(0_0_0/5%)] hover:bg-destructive/90 data-pressed:bg-destructive/90 *:data-[slot=button-loading-indicator]:text-white [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none",
  "destructive-outline":
    "border-input bg-popover not-dark:bg-clip-padding text-destructive-foreground shadow-xs not-disabled:not-active:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] hover:border-destructive/32 hover:bg-destructive/4 data-pressed:border-destructive/32 data-pressed:bg-destructive/4 *:data-[slot=button-loading-indicator]:text-foreground dark:bg-input/32 dark:not-disabled:before:shadow-[0_-1px_--theme(--color-white/2%)] dark:not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] [:disabled,:active,[data-pressed]]:shadow-none",
  ghost:
    "border-transparent text-foreground hover:bg-accent data-pressed:bg-accent *:data-[slot=button-loading-indicator]:text-foreground",
  link: "border-transparent text-foreground underline-offset-4 hover:underline data-pressed:underline *:data-[slot=button-loading-indicator]:text-foreground",
  outline:
    "border-input bg-popover not-dark:bg-clip-padding text-foreground shadow-xs not-disabled:not-active:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] hover:bg-accent/50 data-pressed:bg-accent/50 *:data-[slot=button-loading-indicator]:text-foreground dark:bg-input/32 dark:data-pressed:bg-input/64 dark:hover:bg-input/64 dark:not-disabled:before:shadow-[0_-1px_--theme(--color-white/2%)] dark:not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] [:disabled,:active,[data-pressed]]:shadow-none",
  secondary:
    "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/90 data-pressed:bg-secondary/90 *:data-[slot=button-loading-indicator]:text-secondary-foreground [:active,[data-pressed]]:bg-secondary/80",
};

interface ButtonLook {
  readonly variant?: keyof typeof VARIANTS;
  readonly size?: keyof typeof SIZES;
  readonly class?: string | undefined;
}

export const buttonClass = ({
  variant = "default",
  size = "default",
  class: className,
}: ButtonLook = {}) => cn(BASE, SIZES[size], VARIANTS[variant], className);

interface ButtonOptions extends ButtonLook {
  readonly type?: "button" | "submit";
  readonly disabled?: boolean;
  readonly loading?: boolean;
}

export const Button = <M>(h: Html.H<M>, options: ButtonOptions = {}) => {
  const { disabled = false, loading = false, type = "button", ...look } = options;
  return h.button
    .class(buttonClass(look))
    .attrs({
      type,
      "aria-disabled": loading ? "true" : undefined,
      "data-loading": loading ? "" : undefined,
      "data-slot": "button",
    })
    .disabled(disabled || loading)
    .children(
      loading
        ? Spinner(h, "pointer-events-none absolute").attr("data-slot", "button-loading-indicator")
        : null,
    );
};

export const ButtonLink = <M>(h: Html.H<M>, href: string, look: ButtonLook = {}) =>
  h.a.class(buttonClass(look)).attrs({ href, "data-slot": "button" });

const PRESSABLE = {
  bare: "",
  icon: "flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground",
  name: "rounded-sm text-start underline-offset-2 hover:underline",
  row: "flex w-full items-center text-start hover:bg-row-hover focus-visible:bg-row-hover focus-visible:ring-inset",
};

export const Pressable = <M>(h: Html.H<M>, look: keyof typeof PRESSABLE, className?: string) =>
  h.button
    .class(
      cn("outline-none focus-visible:ring-2 focus-visible:ring-ring", PRESSABLE[look], className),
    )
    .attr("type", "button");
