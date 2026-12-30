import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";

const EntryFieldMessage = UiSchema.TaggedEnum({ UpdatedEntry: { value: Schema.String } });

export const EntryFieldEvents = UiSchema.TaggedEnum({ Changed: { value: Schema.String } });

export const EntryField = Html.component({
  name: "EntryField",
  props: Schema.Struct({
    kind: Schema.Literals(["day", "month", "name"]),
    label: Schema.String,
    value: Schema.String,
    placeholder: Schema.optional(Schema.String),
    hint: Schema.optional(Schema.String),
  }),
  model: Schema.Null,
  message: EntryFieldMessage,
  events: EntryFieldEvents,
}).make({
  init: () => null,
  update: ($, { value }) =>
    value === "" && $.props.kind !== "name" ? $.model : $.emit(EntryFieldEvents.Changed({ value })),
  view: (h) => {
    const { hint, kind, label, placeholder, value } = h.props;

    return LabeledField(
      h,
      label,
      (id) =>
        TextInput(h, {
          id,
          value,
          placeholder,
          type: ({ day: "date", month: "month", name: "text" } as const)[kind],
          invalid: kind === "name" && value.trim() === "",
          onUpdate: (next) => EntryFieldMessage.UpdatedEntry({ value: next }),
        }),
      hint === undefined ? null : h.span.class("text-xs text-muted-foreground").children(hint),
    );
  },
});
