import { Effect } from "effect";

export const answerKeys = (node: HTMLElement, answer: (event: KeyboardEvent) => void) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const stop = new AbortController();

      node.addEventListener("keydown", answer, { signal: stop.signal });

      return stop;
    }),
    (stop) =>
      Effect.sync(() => {
        stop.abort();
      }),
  );
