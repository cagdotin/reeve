import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";

const NEAR_PX = 48;

export const StayAtEnd = Mount.makeStream(
  "StayAtEnd",
  {
    args: {
      thread: Schema.NullOr(Schema.String),
      lines: Schema.Finite,
      written: Schema.Finite,
    },
  },
  (scroller: HTMLElement, first, changes) =>
    Stream.unwrap(
      Effect.gen(function* stayAtEnd() {
        const state = { ...first, following: true };

        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const stop = new AbortController();

            scroller.addEventListener(
              "scroll",
              () => {
                const below = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;

                state.following = below < NEAR_PX;
              },
              { passive: true, signal: stop.signal },
            );

            return stop;
          }),
          (stop) =>
            Effect.sync(() => {
              stop.abort();
            }),
        );

        return changes.pipe(
          Stream.tap(({ thread }) =>
            Effect.sync(() => {
              state.following ||= thread !== state.thread;
              state.thread = thread;

              if (state.following && thread !== null) {
                scroller.scrollTop = scroller.scrollHeight;
              }
            }),
          ),
          Stream.drain,
        );
      }),
    ),
);
