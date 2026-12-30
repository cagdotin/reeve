import { Effect, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { Desktop } from "../services/Desktop.ts";

const DesktopWindowMessage = UiSchema.TaggedEnum({ ChangedFullScreen: { on: Schema.Boolean } });

export const DesktopWindow = Html.component({
  name: "DesktopWindow",
  model: Schema.Struct({ mac: Schema.Boolean, fullScreen: Schema.Boolean }),
  message: DesktopWindowMessage,
}).make({
  init: () => ({ mac: false, fullScreen: false }),
  update: { ChangedFullScreen: (_, { on }) => ({ mac: true, fullScreen: on }) },
  subscriptions: () => [
    Subscription.make("full-screen", [], () =>
      Stream.unwrap(
        Effect.gen(function* followFullScreen() {
          const { fullScreen } = yield* Desktop;

          return fullScreen.pipe(
            Stream.map((on) => DesktopWindowMessage.ChangedFullScreen({ on })),
          );
        }),
      ),
    ),
  ],
  head: ({ model }) => [
    ...(model.mac ? [HtmlHead.htmlData("data-desktop", "mac")] : []),
    ...(model.fullScreen ? [HtmlHead.htmlData("data-fullscreen", "")] : []),
  ],
  view: (h) =>
    h.div
      .class("fixed inset-x-0 top-0 hidden h-10 app-drag desktop-mac:block")
      .attrs({ "aria-hidden": "true", hidden: "" }),
});
