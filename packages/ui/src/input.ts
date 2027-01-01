import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";
import { onceLeft } from "./leaving.ts";
import { SelectOnFocus } from "./select-on-focus.ts";

export const inputFrameClass = (className?: string) =>
  cn(
    "relative inline-flex w-full rounded-lg border border-input bg-background not-dark:bg-clip-padding text-base shadow-xs ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-aria-invalid:border-destructive/36 has-focus-visible:border-ring has-autofill:bg-foreground/4 has-disabled:opacity-64 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none has-focus-visible:ring-[3px] sm:text-sm dark:bg-input/32 dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24 dark:not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
    className,
  );

const CONTROL =
  "h-8.5 w-full min-w-0 rounded-[inherit] px-[calc(--spacing(3)-1px)] text-foreground leading-8.5 outline-none [transition:background-color_5000000s_ease-in-out_0s] placeholder:text-muted-foreground/72 sm:h-7.5 sm:leading-7.5 autofill:[-webkit-text-fill-color:var(--foreground)]";

const SEARCH =
  "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none";

const FILE =
  "text-muted-foreground file:me-3 file:bg-transparent file:font-medium file:text-foreground file:text-sm";

export const inputClass = (type?: string) =>
  cn(CONTROL, type === "search" && SEARCH, type === "file" && FILE);

export const Input = <M, R = never>(
  h: Html.H<M>,
  control: View.Content<M, R>,
  className?: string,
) =>
  h.span
    .class(inputFrameClass(className))
    .attrs({ "data-size": "default", "data-slot": "input-control" })
    .children(control);

export const cellClass = (className?: string) =>
  cn(
    "h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 text-sm outline-none placeholder:text-muted-foreground/72 hover:border-input focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/24 sm:h-6",
    className,
  );

interface TextInputOptions<M> {
  readonly value: string;
  readonly onUpdate: (value: string) => M;
  readonly label?: string;
  readonly type?: "text" | "search" | "date" | "month" | "time" | "number" | "password";
  readonly placeholder?: string | undefined;
  readonly id?: string;
  readonly inputMode?: string;
  readonly autofocus?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly enterKeyHint?: string;
  readonly selectsOnFocus?: boolean;
  readonly maxLength?: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly onLeave?: M;
  readonly class?: string;
}

const flag = (on: boolean | undefined) => (on === true ? "" : undefined);

const count = (value: number | undefined) => (value === undefined ? undefined : String(value));

export const TextInput = <M>(h: Html.H<M>, options: TextInputOptions<M>) => {
  const control = h.input
    .class(inputClass(options.type))
    .attrs({
      id: options.id,
      type: options.type ?? "text",
      placeholder: options.placeholder,
      inputmode: options.inputMode,
      enterkeyhint: options.enterKeyHint,
      autofocus: flag(options.autofocus),
      readonly: flag(options.readOnly),
      required: flag(options.required),
      maxlength: count(options.maxLength),
      min: count(options.min),
      max: count(options.max),
      step: count(options.step),
      "aria-label": options.label,
      "aria-invalid": options.invalid === true ? "true" : undefined,
      "data-slot": "input",
    })
    .disabled(options.disabled === true)
    .value(options.value)
    .on("input", ({ value }) => options.onUpdate(value));
  const left =
    options.onLeave === undefined ? control : control.on("blur", onceLeft(options.onLeave));
  return Input(
    h,
    options.selectsOnFocus === true ? left.onMount(SelectOnFocus()) : left,
    options.class,
  );
};

interface FileInputOptions<M> {
  readonly id?: string;
  readonly label?: string;
  readonly accept?: string;
  readonly required?: boolean;
  readonly onChoose: (files: readonly File[]) => M;
}

export const FileInput = <M>(h: Html.H<M>, options: FileInputOptions<M>) =>
  Input(
    h,
    h.input
      .class(inputClass("file"))
      .attrs({
        id: options.id,
        type: "file",
        accept: options.accept,
        required: flag(options.required),
        "aria-label": options.label,
        "data-slot": "input",
      })
      .on("change", ({ files }) => options.onChoose(files)),
  );
