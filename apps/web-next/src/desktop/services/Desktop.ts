import { Context, Effect, Layer, Option, Queue, Stream } from "effect";
import type { ReeveDesktopBridge } from "../bridge.ts";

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

export class Desktop extends Context.Service<
  Desktop,
  {
    readonly bridge: Option.Option<ReeveDesktopBridge>;
    readonly fullScreen: Stream.Stream<boolean>;
  }
>()("@reeve/web-next/desktop/services/Desktop") {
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
      };
    }),
  );

  static readonly layerNone = Layer.succeed(Desktop, {
    bridge: Option.none(),
    fullScreen: Stream.empty,
  });
}
