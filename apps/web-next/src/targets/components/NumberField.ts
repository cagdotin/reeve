import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { OpenBook } from "#books/components/OpenBook";
import { readField, showField } from "../field-text.ts";

const NumberFieldMessage = UiSchema.TaggedEnum({
  UpdatedText: { text: Schema.String },
  LeftField: {},
});

export const NumberFieldEvents = UiSchema.TaggedEnum({ Changed: { value: Schema.Finite } });

export const NumberField = Html.component({
  name: "NumberField",
  props: Schema.Struct({
    kind: Schema.Literals(["money", "count", "percent"]),
    label: Schema.String,
    value: Schema.Finite,
    min: Schema.optional(Schema.Finite),
    description: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String) }),
  message: NumberFieldMessage,
  events: NumberFieldEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ typed: null }),
  update: {
    UpdatedText: ($, { text }) => {
      const { kind, min = 1 } = $.props;
      const value = readField($.reads.book, { kind, min }, text);
      const typed = $.evolve({ typed: text });

      return value === null ? typed : typed.emit(NumberFieldEvents.Changed({ value }));
    },
    LeftField: ($) => {
      const { kind, min = 1 } = $.props;
      const { typed } = $.model;

      return kind === "money" &&
        typed !== null &&
        readField($.reads.book, { kind, min }, typed) !== null
        ? $.evolve({ typed: null })
        : $.model;
    },
  },
  view: (h, { typed }) => {
    const { description, kind, label, min = 1, value } = h.props;
    const { book } = h.reads;
    const text = typed ?? showField(book, kind, value);

    return LabeledField(
      h,
      label,
      (id) =>
        TextInput(h, {
          id,
          value: text,
          inputMode: kind === "count" ? "numeric" : "decimal",
          invalid: readField(book, { kind, min }, text) === null,
          selectsOnFocus: kind === "money",
          class: kind === "money" ? "tabular-nums" : "",
          onUpdate: (next) => NumberFieldMessage.UpdatedText({ text: next }),
          onLeave: NumberFieldMessage.LeftField(),
        }),
      description === undefined
        ? null
        : h.p.class("text-muted-foreground text-xs").children(description),
    );
  },
});
