import { Clock, Duration, Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { nextFrame } from "./next-frame.ts";

const PATIENCE = Duration.seconds(4);

const TAKES_OVER = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

const reach = (scroller: HTMLElement, top: number) =>
  Effect.sync(() => {
    scroller.scrollTop = top;

    return Math.abs(scroller.scrollTop - top) <= 1;
  });

const personTakesOver = (scroller: HTMLElement) =>
  Stream.mergeAll(
    TAKES_OVER.map((event) => Stream.fromEventListener(scroller, event)),
    { concurrency: "unbounded" },
  ).pipe(Stream.runHead);

const scrollBack = Effect.fnUntraced(function* scrollBack(scroller: HTMLElement, top: number) {
  const started = yield* Clock.currentTimeMillis;

  const attempt: Effect.Effect<void> = Effect.gen(function* attemptScroll() {
    const reached = yield* reach(scroller, top);
    const now = yield* Clock.currentTimeMillis;

    if (reached || now - started > Duration.toMillis(PATIENCE)) {
      return;
    }

    yield* nextFrame;
    yield* attempt;
  });

  yield* Effect.raceFirst(attempt, personTakesOver(scroller));
});

export const RememberScroll = Mount.makeStream(
  "RememberScroll",
  { args: { entry: Schema.Finite, place: Schema.String, popped: Schema.Boolean } },
  (scroller: HTMLElement, first, changes) =>
    Stream.unwrap(
      Effect.sync(() => {
        const tops = new Map<number, number>();
        const at = { ...first, restoring: false };

        const recording = Stream.fromEventListener(scroller, "scroll").pipe(
          Stream.tap(() =>
            Effect.sync(() => {
              if (!at.restoring) {
                tops.set(at.entry, scroller.scrollTop);
              }
            }),
          ),
        );

        const following = changes.pipe(
          Stream.switchMap((next) =>
            Stream.fromEffect(
              Effect.gen(function* follow() {
                const moved = next.place !== at.place;
                const known = next.popped && next.entry !== at.entry ? tops.get(next.entry) : null;

                Object.assign(at, next, { restoring: false });

                if (known !== null && known !== undefined) {
                  at.restoring = true;
                  yield* scrollBack(scroller, known);
                  at.restoring = false;
                } else if (moved) {
                  scroller.scrollTo({ top: 0, left: 0 });
                }
              }),
            ),
          ),
        );

        return Stream.merge(recording, following).pipe(Stream.drain);
      }),
    ),
);
