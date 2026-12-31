import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";

export const RevealNearest = Mount.makeStream("RevealNearest", {}, (node: HTMLElement) =>
  Stream.fromEffectDrain(
    Effect.sync(() => {
      node.scrollIntoView({ block: "nearest" });
    }),
  ),
);
