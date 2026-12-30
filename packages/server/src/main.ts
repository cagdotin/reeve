import { NodeRuntime } from "@effect/platform-node";
import { defaultHome } from "@reeve/engine";
import { Config, Console, Effect } from "effect";
import { homedir } from "node:os";
import { startServer } from "./index.ts";

const home = defaultHome(process.env, homedir());

const devServer = Effect.gen(function* devServer() {
  const port = yield* Config.Number("REEVE_PORT").pipe(Config.withDefault(4620));

  const devUrl = yield* Config.String("REEVE_WEB_URL").pipe(
    Config.withDefault("http://localhost:5620"),
  );

  const server = yield* Effect.acquireRelease(
    Effect.promise(() => startServer({ home, port })),
    (started) => Effect.promise(() => started.close()),
  );

  yield* Console.log(`reeve API on ${server.url}`);
  yield* Console.log(`Open ${devUrl}`);

  return yield* Effect.never;
});

NodeRuntime.runMain(Effect.scoped(devServer));
