import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { TextInput } from "@reeve/ui-next/input";
import { listedTexts } from "../listed-texts.ts";

const TextsInputMessage = UiSchema.TaggedEnum({ UpdatedText: { text: Schema.String } });

export const TextsInputEvents = UiSchema.TaggedEnum({
  Updated: { texts: Schema.Array(Schema.String) },
});

export const TextsInput = Html.component({
  name: "TextsInput",
  props: Schema.Struct({ texts: Schema.Array(Schema.String) }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String) }),
  message: TextsInputMessage,
  events: TextsInputEvents,
}).make({
  init: () => ({ typed: null }),
  update: ($, { text }) =>
    $.evolve({ typed: text }).emit(TextsInputEvents.Updated({ texts: listedTexts(text) })),
  view: (h, { typed }) =>
    TextInput(h, {
      label: "Values, separated by commas",
      placeholder: "One, another",
      value: typed ?? h.props.texts.join(", "),
      onUpdate: (text) => TextsInputMessage.UpdatedText({ text }),
    }),
});
