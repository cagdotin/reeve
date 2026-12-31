import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { inputClass, Input } from "@reeve/ui/input";
import { onceLeft } from "@reeve/ui/leaving";

const NameFieldMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { text: Schema.String },
  PressedEnter: {},
  LeftField: {},
});

export const NameFieldEvents = UiSchema.TaggedEnum({ Committed: { name: Schema.String } });

const Field = Html.ref("NameField", "input");

export const NameField = Html.component({
  name: "NameField",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.String,
    placeholder: Schema.String,
  }),
  model: Schema.Struct({ draft: Schema.NullOr(Schema.String) }),
  message: NameFieldMessage,
  events: NameFieldEvents,
  restore: false,
}).make({
  init: () => ({ draft: null }),
  update: {
    UpdatedDraft: ($, { text }) => $.set({ draft: text }),
    PressedEnter: ($) => $.run(HtmlCommand.Blur.make({ ref: Field }).pipe(Command.asNoop)),
    LeftField: ($) => {
      const name = ($.model.draft ?? $.props.value).trim();
      const left = $.set({ draft: null });
      return $.model.draft === null || name === $.props.value
        ? left
        : left.emit(NameFieldEvents.Committed({ name }));
    },
  },
  view: (h, { draft }) => {
    const { label, placeholder, value } = h.props;
    return Input(
      h,
      h.input
        .ref(Field)
        .class(inputClass())
        .attrs({ "aria-label": label, placeholder, "data-slot": "input" })
        .value(draft ?? value)
        .on("input", (input) => NameFieldMessage.UpdatedDraft({ text: input.value }))
        .on("blur", onceLeft(NameFieldMessage.LeftField()))
        .on("keydown", ({ key }) =>
          key === "Enter" ? NameFieldMessage.PressedEnter() : undefined,
        ),
      "w-36",
    );
  },
});
