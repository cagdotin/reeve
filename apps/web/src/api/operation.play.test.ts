import { layer } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { Toaster, ToasterRelay, ToastProvider, Toasts } from "@reeve/ui/toasts";
import { refusingServer } from "#testing/refusing-server";
import { describeFailure } from "./failure.ts";
import { whenDone } from "./operation.ts";
import { TryUpdatePayee, UpdatePayee } from "./operations.ts";

const Message = UiSchema.TaggedEnum({
  ClickedWrite: {},
  ClickedAttempt: {},
  Settled: { text: Schema.String },
});

const rename = { params: { book: "b1", id: "p1" }, payload: { name: "Bakery" } };

const Form = Html.component({
  name: "Form",
  model: Schema.Struct({ text: Schema.String }),
  message: Message,
})
  .make({
    init: () => ({ text: "waiting" }),
    update: {
      ClickedWrite: ($) =>
        $.run(
          UpdatePayee.make(rename).pipe(
            Command.map(
              whenDone(
                () => Message.Settled({ text: "written" }),
                () => Message.Settled({ text: "the write was refused" }),
              ),
            ),
          ),
        ),
      ClickedAttempt: ($) =>
        $.run(
          TryUpdatePayee.make(rename).pipe(
            Command.match({
              onSuccess: () => Message.Settled({ text: "attempted" }),
              onFailure: (problem) =>
                Message.Settled({ text: `mine to show: ${describeFailure(problem).message}` }),
            }),
          ),
        ),
      Settled: (_, { text }) => ({ text }),
    },
    view: (h, { text }) =>
      ToastProvider(h, {
        props: {},
        view: (toasts) =>
          h.div(
            h.button.on("click", Message.ClickedWrite()).children("Write"),
            h.button.on("click", Message.ClickedAttempt()).children("Attempt"),
            h.p(text),
            ToasterRelay(h, {}),
            Toasts(h, toasts),
          ),
      }),
  })
  .pipe(Component.provide(Layer.merge(UpdatePayee.layer, TryUpdatePayee.layer)));

const said = /^reeve's answer could not be read/u;

layer(
  refusingServer.pipe(Layer.provideMerge(Toaster.layer), Layer.provideMerge(TestHost.layer())),
  {
    buildPerTest: true,
  },
)("a server that refuses a change", (it) => {
  it.effect("a write says so in a toast, and the page hears it was refused", () =>
    Effect.gen(function* writes() {
      const play = yield* HtmlPlay.make(Form, {});
      yield* play.click(Locator.text("Write"));
      yield* play.expect(Locator.text("the write was refused")).toExist();
      yield* play.expect(Locator.text(said)).toExist();
    }),
  );

  it.effect("an attempt leaves the words to whoever asked, with no toast", () =>
    Effect.gen(function* attempts() {
      const play = yield* HtmlPlay.make(Form, {});
      yield* play.click(Locator.text("Attempt"));
      yield* play.expect(Locator.text(/^mine to show: reeve's answer/u)).toExist();
      yield* play.expect(Locator.text(said)).toBeAbsent();
    }),
  );
});
