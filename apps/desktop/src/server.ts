import { startServer } from "@reeve/server";
import { Config, Effect, Fiber, Option, Predicate, Schema } from "effect";
import type { ChildMessage } from "./backend.ts";

class StartFailed extends Schema.TaggedError<StartFailed, { readonly brand: unique symbol }>()(
  "StartFailed",
  { code: Schema.String, cause: Schema.Defect() },
) {
  override get message(): string {
    return Predicate.isError(this.cause) ? this.cause.message : String(this.cause);
  }
}

const startFailed = (cause: unknown) =>
  new StartFailed({
    code: Predicate.hasProperty(cause, "code") && Predicate.isString(cause.code) ? cause.code : "",
    cause,
  });

const send = (message: ChildMessage) =>
  Effect.callback((resume: (sent: Effect.Effect<void>) => void) => {
    if (process.send === undefined) {
      resume(Effect.void);
    } else {
      process.send(message, () => {
        resume(Effect.void);
      });
    }
  });

const exit = (code: number) => Effect.sync(() => process.exit(code));

const stopAsked = Effect.callback((resume: (asked: Effect.Effect<void>) => void) => {
  const ask = () => {
    resume(Effect.void);
  };

  process.once("SIGTERM", ask);
  process.once("SIGINT", ask);
  process.once("disconnect", ask);

  if (process.send !== undefined && !process.connected) {
    ask();
  }
});

const serve = Effect.gen(function* serve() {
  const stopping = yield* Effect.forkChild(stopAsked, { startImmediately: true });
  const home = yield* Config.String("REEVE_HOME");
  const port = Number(yield* Config.String("REEVE_PORT"));
  const webDir = Option.getOrUndefined(yield* Config.option(Config.String("REEVE_WEB_DIR")));

  const server = yield* Effect.tryPromise({
    try: () => startServer({ home, port, webDir }),
    catch: startFailed,
  }).pipe(
    Effect.catchTag("StartFailed", (failure) =>
      send({ failed: failure.code, message: failure.message }).pipe(Effect.andThen(exit(1))),
    ),
  );

  yield* send({ listening: server.url });
  yield* Fiber.join(stopping);
  yield* Effect.promise(() => server.close()).pipe(Effect.ensuring(exit(0)));
});

await Effect.runPromise(serve);
