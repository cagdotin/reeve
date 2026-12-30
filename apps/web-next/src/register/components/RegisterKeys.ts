import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { onKey } from "#keys/keys";

const RegisterKeysMessage = UiSchema.TaggedEnum({ PressedAdd: {}, PressedClear: {} });

export const RegisterKeysEvents = UiSchema.TaggedEnum({
  RequestedNew: {},
  RequestedClear: {},
});

export const RegisterKeys = Html.component({
  name: "RegisterKeys",
  props: Schema.Struct({ adds: Schema.Boolean, clears: Schema.Boolean }),
  model: Schema.Null,
  message: RegisterKeysMessage,
  events: RegisterKeysEvents,
}).make({
  init: () => null,
  update: {
    PressedAdd: ($) => $.emit(RegisterKeysEvents.RequestedNew()),
    PressedClear: ($) => $.emit(RegisterKeysEvents.RequestedClear()),
  },
  subscriptions: ({ props }) => [
    HtmlSubscription.keySequences([
      ...(props.adds ? onKey("addTransaction", RegisterKeysMessage.PressedAdd()) : []),
      ...(props.clears ? onKey("clearSelection", RegisterKeysMessage.PressedClear()) : []),
    ]),
  ],
  view: (h) => h.div.attr("hidden", ""),
});
