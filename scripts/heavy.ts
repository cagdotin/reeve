import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Console, Effect, FileSystem, Option, Path } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

const HEAVY_COMMANDS_AT_ONCE = 2;

const tryLock = (file: string) =>
  Effect.sync(() => {
    const lock = new DatabaseSync(file, { timeout: 0 });

    try {
      lock.exec("BEGIN EXCLUSIVE");

      return Option.some(lock);
    } catch {
      lock.close();

      return Option.none();
    }
  });

const takeSlot = Effect.fn("Heavy.takeSlot")(function* takeSlot() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* Config.String("HOME");

  const cache = yield* Config.String("XDG_CACHE_HOME").pipe(
    Config.withDefault(path.join(home, ".cache")),
  );

  const folder = path.join(cache, "reeve", "slots");
  yield* fs.makeDirectory(folder, { recursive: true });

  let told = false;

  while (true) {
    for (let slot = 0; slot < HEAVY_COMMANDS_AT_ONCE; slot += 1) {
      const lock = yield* tryLock(path.join(folder, `${slot}.lock`));

      if (Option.isSome(lock)) {
        return { lock: lock.value, slot };
      }
    }

    if (!told) {
      told = true;
      yield* Console.log(
        `Waiting: ${HEAVY_COMMANDS_AT_ONCE} heavy commands already run on this machine.`,
      );
    }

    yield* Effect.sleep("500 millis");
  }
});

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

  const held = yield* Config.String("REEVE_SLOT").pipe(Config.withDefault(""));

  process.exitCode = yield* held === ""
    ? Effect.acquireUseRelease(
        takeSlot(),
        ({ slot }) => run({ REEVE_SLOT: String(slot) }),
        ({ lock }) =>
          Effect.sync(() => {
            lock.close();
          }),
      )
    : run({});
});

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)));
