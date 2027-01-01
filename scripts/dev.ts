import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { chosenHome, devHome, fillOnce, realHome } from "./dev-home.ts";

const dev = Effect.gen(function* dev() {
  const home = chosenHome ?? devHome;
  if (chosenHome === undefined) {
    yield* fillOnce(realHome, home);
  }
  yield* Console.log(`reeve's home: ${home}`);
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const child = yield* spawner.spawn(
    ChildProcess.make(
      "pnpm",
      [
        "--parallel",
        "--filter",
        "@reeve/web",
        ...process.argv.slice(2).flatMap((name) => ["--filter", name]),
        "dev",
      ],
      {
        cwd: `${import.meta.dirname}/..`,
        env: { REEVE_HOME: home },
        extendEnv: true,
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
      },
    ),
  );
  process.exitCode = yield* child.exitCode;
}).pipe(Effect.scoped);

NodeRuntime.runMain(dev.pipe(Effect.provide(NodeServices.layer)));
