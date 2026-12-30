import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Label } from "@reeve/ui-next/field";
import { RadioGroup } from "@reeve/ui-next/radio-group";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { Switch } from "@reeve/ui-next/switch";
import { EntryField } from "./EntryField.ts";
import { NumberField } from "./NumberField.ts";

export interface Option<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly group?: string;
}

const optionNamed = <T extends string>(options: readonly Option<T>[], value: string) =>
  options.find((option) => option.value === value)?.value;

interface FieldOptions<M, A> {
  readonly scope: string;
  readonly label: string;
  readonly value: A;
  readonly onChange: (value: A) => M;
}

export interface NumberOptions<M> extends FieldOptions<M, number> {
  readonly kind: "money" | "count" | "percent";
  readonly min?: number;
  readonly description?: string;
}

export const Numbered = <M>(h: Html.H<M>, { onChange, scope, ...props }: NumberOptions<M>) =>
  NumberField(h, {
    key: `${scope}:${props.label}`,
    props,
    onEmit: { Changed: ({ value }) => onChange(value) },
  });

export interface EntryOptions<M> extends FieldOptions<M, string> {
  readonly kind: "day" | "month" | "name";
  readonly placeholder?: string;
  readonly hint?: string | undefined;
}

export const Entered = <M>(h: Html.H<M>, { onChange, scope, ...props }: EntryOptions<M>) =>
  EntryField(h, {
    key: `${scope}:${props.label}`,
    props,
    onEmit: { Changed: ({ value }) => onChange(value) },
  });

export interface PickedOptions<M, T extends string> {
  readonly scope: string;
  readonly label: string;
  readonly value: string | null;
  readonly items: readonly Option<T>[];
  readonly onChange: (value: T) => M;
}

export const Picked = <M, T extends string>(
  h: Html.H<M>,
  { items, label, onChange, scope, value }: PickedOptions<M, T>,
) =>
  h.div
    .key(`${scope}:${label}`)
    .class("flex flex-col gap-2")
    .children(
      h.span.class("text-base/4.5 font-medium sm:text-sm/4").children(label),
      ChoiceSelect(h, {
        key: `${scope}:${label}`,
        props: { items, value, label },
        onEmit: {
          Picked: (event) => {
            const picked = optionNamed(items, event.value);

            return picked === undefined ? undefined : onChange(picked);
          },
        },
      }),
    );

export interface SwitchedOptions<M> {
  readonly label: string;
  readonly description?: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => M;
}

export const Switched = <M>(h: Html.H<M>, options: SwitchedOptions<M>) =>
  Label(h, "flex items-start justify-between gap-3 font-normal")
    .key(options.label)
    .children(
      h.span
        .class("flex flex-col gap-0.5")
        .children(
          h.span.class("text-sm").children(options.label),
          options.description === undefined
            ? null
            : h.span.class("text-xs text-muted-foreground").children(options.description),
        ),
      Switch(h, { checked: options.checked, onToggle: options.onChange }),
    );

export interface CardChoice<M, T extends string, R> extends Option<T> {
  readonly content?: View.Content<M, R> | null;
}

export interface ChoiceCardsOptions<M, T extends string, R> {
  readonly scope: string;
  readonly label: string;
  readonly value: T;
  readonly options: readonly CardChoice<M, T, R>[];
  readonly onChange: (value: T) => M;
}

export const ChoiceCards = <M, T extends string, R = never>(
  h: Html.H<M>,
  { label, onChange, options, scope, value }: ChoiceCardsOptions<M, T, R>,
) =>
  RadioGroup(h, {
    key: `${scope}:${label}`,
    label,
    value,
    items: options.map((option) => ({ value: option.value, label: option.label })),
    class: "gap-2",
    onPick: (picked) => onChange(optionNamed(options, picked) ?? value),
    children: (radio) =>
      options.map((option) => {
        const chosen = option.value === value;

        return h.div
          .key(option.value)
          .class(
            cn(
              "rounded-lg border px-3 py-2.5 transition-colors",
              chosen ? "border-primary/40 bg-primary/4" : "bg-background",
            ),
          )
          .children(
            Label(h, "flex items-center gap-2.5 font-normal").children(
              radio(option.value),
              h.span.class("text-sm").children(option.label),
            ),
            chosen && option.content !== undefined && option.content !== null
              ? h.div.class("mt-2.5 grid gap-3 ps-7").children(option.content)
              : null,
          );
      }),
  });
