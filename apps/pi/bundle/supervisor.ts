import { defaultHome } from "@reeve/engine";
import { Console, Effect, Fiber } from "effect";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { runBackend } from "../../desktop/src/backend.ts";
import type { Problem } from "../../desktop/src/backend.ts";

const ANY_FREE_PORT = 0;

const tell = (told: { readonly url: string } | { readonly problem: Problem }) =>
  Effect.sync(() => {
    process.send?.(told);
  });

const retryAsked = Effect.callback((resume: (asked: Effect.Effect<void>) => void) => {
  process.once("message", () => {
    resume(Effect.void);
  });
});

const piIsGone = Effect.callback((resume: (gone: Effect.Effect<void>) => void) => {
  const gone = () => {
    resume(Effect.void);
  };
  process.once("disconnect", gone);
  process.once("SIGTERM", gone);
  process.once("SIGINT", gone);
});

const supervise = Effect.gen(function* supervise() {
  const backend = yield* Effect.forkChild(
    runBackend({
      home: defaultHome(process.env, homedir()),
      port: ANY_FREE_PORT,
      webDir: fileURLToPath(new URL("site", import.meta.url)),
      binary: process.execPath,
      script: fileURLToPath(new URL("server.mjs", import.meta.url)),
      onServer: (url) => tell({ url }),
      onProblem: (problem) => tell({ problem }).pipe(Effect.andThen(retryAsked)),
    }).pipe(Effect.tapCause((cause) => Console.error(cause))),
  );
  yield* Effect.raceFirst(piIsGone, Fiber.join(backend));
  yield* Fiber.interrupt(backend);
});

await Effect.runPromise(supervise);
process.exit();
