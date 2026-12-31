import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "./cn.ts";
import { TextInput } from "./input.ts";

export const LABEL =
  "inline-flex items-center gap-2 font-medium text-base/4.5 text-foreground sm:text-sm/4";

export const Label = <M>(h: Html.H<M>, className?: string) =>
  h.label.class(cn(LABEL, className)).attr("data-slot", "label");

type FieldHelper<M> = Html.H<M> & { readonly id: (name: string) => string };

export const LabeledField = <M, R>(
  h: FieldHelper<M>,
  label: string,
  control: (id: string) => View.Content<M, R>,
  hint: View.Content<M> | null = null,
) => {
  const id = h.id(`field-${label.replaceAll(" ", "-")}`);
  return h.div
    .class("flex flex-col items-start gap-2")
    .attr("data-slot", "field")
    .children(Label(h).attr("for", id).children(label), control(id), hint);
};

export const TextField = <M>(
  h: FieldHelper<M>,
  label: string,
  input: Omit<Parameters<typeof TextInput<M>>[1], "id" | "label">,
  hint: View.Content<M> | null = null,
) => LabeledField(h, label, (id) => TextInput(h, { ...input, id }), hint);
