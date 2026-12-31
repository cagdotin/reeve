import { Effect, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Desktop } from "#desktop/services/Desktop";
import { StepSchema } from "#desktop/step";
import { stepping } from "../stepping.ts";
import { Trail } from "./Trail.ts";

const DesktopStepsMessage = UiSchema.TaggedEnum({ AskedStep: { step: StepSchema } });

export const DesktopSteps = Html.component({
  name: "DesktopSteps",
  model: Schema.Null,
  message: DesktopStepsMessage,
  reads: { trail: Trail },
}).make({
  init: () => null,
  update: { AskedStep: ($, { step }) => $.run(...stepping($.reads.trail, step)) },
  subscriptions: () => [
    Subscription.make("desktop-steps", [], () =>
      Stream.unwrap(
        Effect.gen(function* followSteps() {
          const { steps } = yield* Desktop;
          return steps.pipe(Stream.map((step) => DesktopStepsMessage.AskedStep({ step })));
        }),
      ),
    ),
  ],
  view: (h) => h.div.attr("hidden", ""),
});
