import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { PHONE_QUERY } from "../services/Viewport.ts";

const ScreenMessage = UiSchema.TaggedEnum({ ChangedWidth: { phone: Schema.Boolean } });

export const Screen = Html.component({
  name: "Screen",
  props: Schema.Struct({ initialPhone: Schema.Boolean }),
  model: Schema.Struct({ phone: Schema.Boolean }),
  message: ScreenMessage,
  shares: ({ model }) => model,
}).make({
  init: ($) => ({ phone: $.props.initialPhone }),
  update: { ChangedWidth: ($, { phone }) => $.evolve({ phone }) },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery(PHONE_QUERY, (phone) => ScreenMessage.ChangedWidth({ phone })),
  ],
});
