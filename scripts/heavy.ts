import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Config, Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { isInsideASlot, takeSlot } from "./slot.ts";

const main = Effect.gen(function* heavy() {
  const [program = "false", ...args] = process.argv.slice(2);
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const run = (env: Readonly<Record<string, string>>) =>
    spawner.exitCode(
      ChildProcess.make(program, args, {
        env,
        extendEnv: true,
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
      }),
    );
  const packageScript = yield* Config.String("npm_lifecycle_script").pipe(Config.withDefault(""));
  const scriptName = yield* Config.String("npm_lifecycle_event").pipe(Config.withDefault(""));
  const name = yield* Config.String("REEVE_HEAVY_NAME").pipe(
    Config.withDefault(
      packageScript.includes("scripts/heavy.ts")
        ? `pnpm ${scriptName}`
        : [program, ...args].join(" "),
    ),
  );
  process.exitCode = yield* isInsideASlot()
    ? run({})
    : Effect.acquireRelease(takeSlot(name), ({ release }) => Effect.sync(release), {
        interruptible: true,
      }).pipe(
        Effect.flatMap(({ slot }) => run({ REEVE_SLOT: slot })),
        Effect.scoped,
      );
});

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)));
