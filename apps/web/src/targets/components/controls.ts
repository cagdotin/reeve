import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { Label } from "@reeve/ui/field";
import { RadioGroup } from "@reeve/ui/radio-group";
import { ChoiceSelect } from "@reeve/ui/select";
import { surfaceClass } from "@reeve/ui/surface";
import { Switch } from "@reeve/ui/switch";
import { EntryField } from "./EntryField.ts";
import { NumberField } from "./NumberField.ts";

export interface Option<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly group?: string;
}

interface CardChoice<M, T extends string, R> extends Option<T> {
  readonly content?: View.Content<M, R> | null;
}

interface SwitchedOptions<M> {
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

interface NumberMore {
  readonly min?: number;
  readonly description?: string;
}

interface EntryMore {
  readonly placeholder?: string;
  readonly hint?: string | undefined;
}

const cards = <M, T extends string, R = never>(
  h: Html.H<M>,
  key: string,
  label: string,
  value: T,
  options: readonly CardChoice<M, T, R>[],
  onChange: (value: T) => M,
) =>
  RadioGroup(h, {
    key,
    label,
    value,
    items: options.map((option) => ({ value: option.value, label: option.label })),
    class: "gap-2",
    onPick: (picked) => onChange(options.find((option) => option.value === picked)?.value ?? value),
    children: (radio) =>
      options.map((option) => {
        const chosen = option.value === value;
        return h.div
          .key(option.value)
          .class(
            cn(
              surfaceClass("inset", "px-3 py-2.5 transition-colors"),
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

export const fieldsAt = <M>(h: Html.H<M>, scope: string) => {
  const keyOf = (label: string) => `${scope}:${label}`;
  const numbered =
    (kind: "money" | "count" | "percent") =>
    (label: string, value: number, onChange: (value: number) => M, more: NumberMore = {}) =>
      NumberField(h, {
        key: keyOf(label),
        props: { kind, label, value, ...more },
        onEmit: { Changed: (event) => onChange(event.value) },
      });
  const entered =
    (kind: "day" | "month" | "name") =>
    (label: string, value: string, onChange: (value: string) => M, more: EntryMore = {}) =>
      EntryField(h, {
        key: keyOf(label),
        props: { kind, label, value, ...more },
        onEmit: { Changed: (event) => onChange(event.value) },
      });
  return {
    money: numbered("money"),
    count: numbered("count"),
    percent: numbered("percent"),
    day: entered("day"),
    month: entered("month"),
    name: entered("name"),
    pick: <T extends string>(
      label: string,
      items: readonly Option<T>[],
      value: string | null,
      onChange: (value: T) => M,
    ) =>
      h.div
        .key(keyOf(label))
        .class("flex flex-col gap-2")
        .children(
          h.span.class("text-base/4.5 font-medium sm:text-sm/4").children(label),
          ChoiceSelect(h, { key: keyOf(label), items, value, label, onPick: onChange }),
        ),
    cards: <T extends string, R = never>(
      label: string,
      value: T,
      options: readonly CardChoice<M, T, R>[],
      onChange: (value: T) => M,
    ) => cards(h, keyOf(label), label, value, options, onChange),
  };
};

export type FieldsAt<M> = ReturnType<typeof fieldsAt<M>>;
