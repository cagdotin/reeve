import { expect, it } from "@effect/vitest";
import { Effect, Fiber, Ref } from "effect";
import { TestClock } from "effect/testing";
import { PATIENCE, untilSilent } from "./silence.ts";

it.effect("a server busy for 82 s is not called silent, one quiet for 2 minutes is", () =>
  Effect.gen(function* busyOrSilent() {
    const watch = yield* Effect.forkChild(untilSilent(Effect.never, PATIENCE), {
      startImmediately: true,
    });
    yield* TestClock.adjust("82 seconds");
    expect(watch.pollUnsafe()).toBeUndefined();
    yield* TestClock.adjust("38 seconds");
    yield* Fiber.join(watch);
  }),
);

it.effect("one answer starts the two minutes again", () =>
  Effect.gen(function* answersOnce() {
    const answering = yield* Ref.make(false);
    const watch = yield* Effect.forkChild(untilSilent(Ref.get(answering), PATIENCE), {
      startImmediately: true,
    });
    yield* TestClock.adjust("110 seconds");
    yield* Ref.set(answering, true);
    yield* TestClock.adjust("5 seconds");
    yield* Ref.set(answering, false);
    yield* TestClock.adjust("110 seconds");
    expect(watch.pollUnsafe()).toBeUndefined();
    yield* TestClock.adjust("15 seconds");
    yield* Fiber.join(watch);
  }),
);
