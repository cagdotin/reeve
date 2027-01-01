import { NodeServices } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path, Schema, Stream, SubscriptionRef } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { vi } from "vitest";

// oxlint-disable-next-line landmines/no-flake-masking-timeout -- Each test starts several Node processes one after another, which outlasts the 5 s default on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const root = `${import.meta.dirname}/../../..`;

const HEAVY = "scripts/heavy.ts";

const VITEST = "node_modules/vitest/vitest.mjs";

const OXLINT = "node_modules/oxlint/bin/oxlint";

const FIXTURE = "tools/oxlint/test/fixtures/slot/vitest.config.ts";

const WAITING = "Waiting, not stuck";

const runsUntilItsInputEnds = [
  HEAVY,
  process.execPath,
  "-e",
  "console.log('holder runs'); process.stdin.resume()",
];

const printsThatItRan = [HEAVY, process.execPath, "-e", "console.log('second ran')"];

const scratchCache = Effect.gen(function* scratchCache() {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.makeTempDirectoryScoped({ prefix: "reeve-slot-test-" });
});

const start = Effect.fnUntraced(function* start(cache: string, args: readonly string[]) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const handle = yield* spawner.spawn(
    ChildProcess.make(process.execPath, args, {
      cwd: root,
      env: {
        REEVE_HEAVY_NAME: "",
        REEVE_SLOT: "",
        XDG_CACHE_HOME: cache,
        npm_lifecycle_script: "",
      },
      extendEnv: true,
      forceKillAfter: "2 seconds",
    }),
  );
  const output = yield* SubscriptionRef.make("");
  yield* Stream.decodeText(handle.all).pipe(
    Stream.runForEach((text) => SubscriptionRef.update(output, (before) => before + text)),
    Effect.forkScoped({ startImmediately: true }),
  );
  return {
    exitCode: handle.exitCode,
    endInput: Stream.run(Stream.empty, handle.stdin),
    interrupt: handle.kill({ killSignal: "SIGTERM" }),
    crash: handle.kill({ killSignal: "SIGKILL" }),
    printed: SubscriptionRef.get(output),
    prints: (text: string) =>
      SubscriptionRef.changes(output).pipe(
        Stream.filter((all) => all.includes(text)),
        Stream.runHead,
      ),
  };
});

const startHolder = Effect.fnUntraced(function* startHolder(cache: string) {
  const holder = yield* start(cache, runsUntilItsInputEnds);
  yield* holder.prints("holder runs");
  return holder;
});

const Manifest = Schema.fromJsonString(
  Schema.Struct({ scripts: Schema.Record(Schema.String, Schema.String) }),
);

layer(NodeServices.layer)("one heavy command at a time", (it) => {
  it.effect("makes the second command wait, names the first, and starts when it ends", () =>
    Effect.gen(function* secondWaits() {
      const cache = yield* scratchCache;
      const holder = yield* startHolder(cache);
      const second = yield* start(cache, printsThatItRan);
      yield* second.prints(WAITING);

      expect(yield* second.printed).toContain("holder runs");
      expect(yield* second.printed).not.toContain("second ran\n");

      yield* holder.endInput;
      yield* second.prints("second ran\n");

      expect(yield* second.exitCode).toBe(0);
    }),
  );

  it.effect("lets a limited command run another one", () =>
    Effect.gen(function* nested() {
      const run = yield* start(yield* scratchCache, [HEAVY, process.execPath, ...printsThatItRan]);

      expect(yield* run.exitCode).toBe(0);
      expect(yield* run.printed).toBe("second ran\n");
    }),
  );

  it.effect("frees the slot of a command that is killed", () =>
    Effect.gen(function* killed() {
      const cache = yield* scratchCache;
      const holder = yield* startHolder(cache);
      const second = yield* start(cache, printsThatItRan);
      yield* second.prints(WAITING);
      yield* holder.crash;
      yield* second.prints("second ran\n");
      yield* holder.endInput.pipe(Effect.ignore);
    }),
  );

  it.effect("stops a waiting command at once when it is interrupted", () =>
    Effect.gen(function* interrupted() {
      const cache = yield* scratchCache;
      const holder = yield* startHolder(cache);
      const second = yield* start(cache, printsThatItRan);
      yield* second.prints(WAITING);
      yield* second.interrupt;

      expect(yield* second.printed).not.toContain("second ran\n");

      yield* holder.endInput;
    }),
  );

  it.effect("fails with a fix when the slot cannot be locked", () =>
    Effect.gen(function* unusable() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const cache = yield* scratchCache;
      yield* fs.makeDirectory(path.join(cache, "reeve/slots/0.lock"), { recursive: true });
      const run = yield* start(cache, printsThatItRan);

      expect(yield* run.exitCode).not.toBe(0);
      expect(yield* run.printed).toContain("XDG_CACHE_HOME");
    }),
  );

  it.effect("limits Vitest called directly, and its tests may run limited commands", () =>
    Effect.gen(function* directVitest() {
      const cache = yield* scratchCache;
      const holder = yield* startHolder(cache);
      const tests = yield* start(cache, [VITEST, "run", "--reporter=default", "--config", FIXTURE]);
      yield* tests.prints(WAITING);
      yield* holder.endInput;

      expect(yield* tests.exitCode, yield* tests.printed).toBe(0);
    }),
  );

  it.effect("frees the slot while Vitest watches for changes", () =>
    Effect.gen(function* watching() {
      const cache = yield* scratchCache;
      const watch = yield* start(cache, [
        VITEST,
        "--watch",
        "--reporter=default",
        "--config",
        FIXTURE,
      ]);
      yield* watch.prints("Waiting for file changes");
      const second = yield* start(cache, printsThatItRan);

      expect(yield* second.exitCode).toBe(0);
      expect(yield* second.printed).toBe("second ran\n");
    }),
  );

  it.effect("makes the Vitest suites and Oxlint wait when they are called directly", () =>
    Effect.gen(function* directCalls() {
      const cache = yield* scratchCache;
      const holder = yield* startHolder(cache);
      for (const args of [
        [VITEST, "run", "packages/contract"],
        [VITEST, "run", "--project", "properties"],
        [VITEST, "run", "--config", "packages/e2e/vitest.config.ts"],
        [VITEST, "run", "--config", "tools/oxlint/vitest.config.ts"],
        [OXLINT, HEAVY],
      ]) {
        const run = yield* start(cache, args);
        yield* run.prints(WAITING);
        yield* run.crash;
      }
      yield* holder.endInput;
    }),
  );

  it.effect(
    "sends every package script that lints, checks types or tests through the limiter",
    () =>
      Effect.gen(function* scripts() {
        const fs = yield* FileSystem.FileSystem;
        const unlimited: string[] = [];
        for (const folder of ["", "apps/web/", "apps/pi/", "packages/ui/"]) {
          const manifest = yield* fs
            .readFileString(`${root}/${folder}package.json`)
            .pipe(Effect.flatMap(Schema.decodeEffect(Manifest)));
          for (const [name, script] of Object.entries(manifest.scripts)) {
            if (
              /\b(?:vitest run|oxlint --|tsc --|stryker run|check-desktop)/u.test(script) &&
              !script.includes("scripts/heavy.ts ")
            ) {
              unlimited.push(`${folder}${name}`);
            }
          }
        }

        expect(unlimited).toEqual([]);
      }),
  );
});
