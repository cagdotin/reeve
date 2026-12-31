import { Context, Effect, Layer, Option, Queue, Stream } from "effect";
import type { ReeveDesktopBridge } from "../bridge.ts";
import type { Step } from "../step.ts";
import { swipes } from "./swipes.ts";

const fullScreenOf = (bridge: ReeveDesktopBridge): Stream.Stream<boolean> =>
  Stream.callback<boolean>((queue) =>
    Effect.gen(function* watchFullScreen() {
      yield* Effect.acquireRelease(
        Effect.sync(() =>
          bridge.onFullScreenChange((on) => {
            Queue.offerUnsafe(queue, on);
          }),
        ),
        (stop) => Effect.sync(stop),
      );
      const on = yield* Effect.promise(() => bridge.isFullScreen());
      yield* Queue.offer(queue, on);
    }),
  );

const menuSteps = (bridge: ReeveDesktopBridge): Stream.Stream<Step> =>
  Stream.callback<Step>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        bridge.onStep((step) => {
          Queue.offerUnsafe(queue, step);
        }),
      ),
      (stop) => Effect.sync(stop),
    ),
  );

const stepsOf = (bridge: ReeveDesktopBridge): Stream.Stream<Step> =>
  bridge.platform === "darwin" ? Stream.merge(menuSteps(bridge), swipes) : menuSteps(bridge);

export class Desktop extends Context.Service<
  Desktop,
  {
    readonly bridge: Option.Option<ReeveDesktopBridge>;
    readonly fullScreen: Stream.Stream<boolean>;
    readonly steps: Stream.Stream<Step>;
  }
>()("@reeve/web/desktop/services/Desktop") {
  static readonly layerBrowser = Layer.effect(
    Desktop,
    Effect.sync(() => {
      const bridge = Option.fromUndefinedOr(globalThis.window.reeve);
      return {
        bridge,
        fullScreen: Option.match(bridge, {
          onNone: () => Stream.empty,
          onSome: (found) => (found.platform === "darwin" ? fullScreenOf(found) : Stream.empty),
        }),
        steps: Option.match(bridge, { onNone: () => Stream.empty, onSome: stepsOf }),
      };
    }),
  );

  static readonly layerNone = Layer.succeed(Desktop, {
    bridge: Option.none(),
    fullScreen: Stream.empty,
    steps: Stream.empty,
  });
}
