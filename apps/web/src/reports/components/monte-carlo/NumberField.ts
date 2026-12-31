import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { inputClass, Input } from "@reeve/ui/input";
import { onceLeft } from "@reeve/ui/leaving";
import { shownNumber, typedNumber } from "../../monte-carlo/typed-number.ts";

const NumberFieldMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { text: Schema.String },
  PressedEnter: {},
  PressedEscape: {},
  LeftField: {},
});

export const NumberFieldEvents = UiSchema.TaggedEnum({
  Committed: { value: Schema.NullOr(Schema.Finite) },
});

const Field = Html.ref("NumberField", "input");

export const NumberField = Html.component({
  name: "NumberField",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.NullOr(Schema.Finite),
    scale: Schema.optional(Schema.Finite),
    min: Schema.optional(Schema.Finite),
    max: Schema.optional(Schema.Finite),
    nullable: Schema.optional(Schema.Boolean),
    whole: Schema.optional(Schema.Boolean),
    placeholder: Schema.optional(Schema.String),
    disabled: Schema.optional(Schema.Boolean),
    class: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ draft: Schema.NullOr(Schema.String) }),
  message: NumberFieldMessage,
  events: NumberFieldEvents,
  restore: false,
}).make({
  init: () => ({ draft: null }),
  update: {
    UpdatedDraft: ($, { text }) => $.set({ draft: text }),
    PressedEnter: ($) => $.run(HtmlCommand.Blur.make({ ref: Field }).pipe(Command.asNoop)),
    PressedEscape: ($) => $.set({ draft: null }),
    LeftField: ($) => {
      const { draft } = $.model;
      if (draft === null) {
        return $.model;
      }
      const value = typedNumber(draft, $.props);
      const left = $.set({ draft: null });
      return value === $.props.value ? left : left.emit(NumberFieldEvents.Committed({ value }));
    },
  },
  view: (h, { draft }) => {
    const { class: className, disabled, label, placeholder } = h.props;
    return Input(
      h,
      h.input
        .ref(Field)
        .class(inputClass())
        .attrs({ "aria-label": label, inputmode: "decimal", placeholder, "data-slot": "input" })
        .disabled(disabled === true)
        .value(draft ?? shownNumber(h.props))
        .on("input", ({ value }) => NumberFieldMessage.UpdatedDraft({ text: value }))
        .on("blur", onceLeft(NumberFieldMessage.LeftField()))
        .on("keydown", ({ key }) => {
          if (key === "Enter") {
            return NumberFieldMessage.PressedEnter();
          }
          return key === "Escape" ? NumberFieldMessage.PressedEscape() : undefined;
        }),
      cn("w-20", className),
    );
  },
});
