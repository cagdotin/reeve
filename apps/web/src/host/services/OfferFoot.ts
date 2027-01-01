import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";
import { Host } from "./Host.ts";

export const OfferFoot = Mount.makeStream("OfferFoot", {}, (place: HTMLElement) =>
  Stream.fromEffectDrain(
    Effect.gen(function* offerFoot() {
      const host = yield* Host;
      yield* Effect.acquireRelease(host.offerFoot(place), () => host.withdrawFoot(place));
    }),
  ),
);
