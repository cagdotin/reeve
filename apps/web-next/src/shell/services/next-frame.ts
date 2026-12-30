import { Effect } from "effect";

export const nextFrame = Effect.callback((resume: (done: Effect.Effect<void>) => void) => {
  const frame = globalThis.requestAnimationFrame(() => {
    resume(Effect.void);
  });

  return Effect.sync(() => {
    globalThis.cancelAnimationFrame(frame);
  });
});
