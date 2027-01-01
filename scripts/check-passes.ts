import { Clock, Console, Effect, FileSystem, Option, Path, Ref, Schema } from "effect";
import { ChildProcessSpawner } from "effect/process";

import {
  firstChange,
  keyedEnvironment,
  keyOf,
  machine,
  migrationHistory,
  observe,
  stepEnvironment,
} from "./check-inputs.ts";
import type { Environment, Inputs, Unprovable } from "./check-inputs.ts";

export interface Step {
  readonly args: readonly string[];
  readonly name: string;
  readonly remember?: {
    readonly readsMigrationHistory?: boolean;
    readonly rewrites?: readonly string[];
  };
}

type RunStep<E, R> = (step: Step, env?: Environment) => Effect.Effect<boolean, E, R>;

const FORMAT = 1;

const DAY = 24 * 60 * 60 * 1000;

const KEPT_FOR = 7 * DAY;

const NOTES_ABOUT_PACKAGES_KEPT_FOR = 30 * DAY;

const KEPT_AT_MOST = 2000;

const Pass = Schema.fromJsonString(
  Schema.Struct({
    at: Schema.Finite,
    key: Schema.String,
    root: Schema.String,
    step: Schema.String,
  }),
);

const Installed = Schema.fromJsonString(
  Schema.Struct({
    root: Schema.String,
    units: Schema.Record(
      Schema.String,
      Schema.Struct({ content: Schema.String, stat: Schema.String }),
    ),
  }),
);

let draftsWritten = 0;

const openStore = Effect.fn("CheckPasses.openStore")(function* openStore(folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const passes = path.join(folder, "passes");
  const installed = path.join(folder, "installed");

  const write = Effect.fnUntraced(
    function* write(file: string, text: string) {
      draftsWritten += 1;
      const draft = `${file}.${process.pid}-${draftsWritten}.draft`;
      yield* fs.makeDirectory(path.dirname(file), { recursive: true });
      yield* fs.writeFileString(draft, text);
      yield* fs.rename(draft, file);
    },
    (effect) => Effect.ignore(effect),
  );

  const pruneFolder = Effect.fnUntraced(
    function* pruneFolder(directory: string, keptFor: number) {
      const now = yield* Clock.currentTimeMillis;
      const names = yield* fs.readDirectory(directory);
      const entries = yield* Effect.forEach(
        names,
        (name) => {
          const file = path.join(directory, name);
          return fs.stat(file).pipe(
            Effect.map(({ mtime }) => [
              {
                file,
                at: Option.match(mtime, { onNone: () => 0, onSome: (date) => date.getTime() }),
              },
            ]),
            Effect.orElseSucceed(() => []),
          );
        },
        { concurrency: 16 },
      );
      const newestFirst = entries.flat().toSorted((one, other) => other.at - one.at);
      const stale = newestFirst.filter(
        ({ at }, index) => index >= KEPT_AT_MOST || now - at > keptFor,
      );
      yield* Effect.forEach(stale, ({ file }) => fs.remove(file).pipe(Effect.ignore), {
        discard: true,
      });
    },
    (effect) => Effect.ignore(effect),
  );

  const passFile = (key: string) => path.join(passes, `${key}.json`);
  const installedFile = (root: string) => path.join(installed, `${keyOf(root)}.json`);

  return {
    find: Effect.fnUntraced(function* find(key: string) {
      const now = yield* Clock.currentTimeMillis;
      const pass = yield* fs
        .readFileString(passFile(key))
        .pipe(Effect.flatMap(Schema.decodeEffect(Pass)), Effect.option);
      return pass.pipe(
        Option.filter(({ at, key: of }) => of === key && at <= now && now - at <= KEPT_FOR),
      );
    }),
    forget: (key: string) => fs.remove(passFile(key)).pipe(Effect.ignore),
    knownUnits: (root: string) =>
      fs.readFileString(installedFile(root)).pipe(
        Effect.flatMap(Schema.decodeEffect(Installed)),
        Effect.map((found) => (found.root === root ? found.units : {})),
        Effect.orElseSucceed(() => ({})),
      ),
    prune: Effect.andThen(
      pruneFolder(passes, KEPT_FOR),
      pruneFolder(installed, NOTES_ABOUT_PACKAGES_KEPT_FOR),
    ),
    remember: Effect.fnUntraced(
      function* remember(pass: typeof Pass.Type) {
        yield* write(passFile(pass.key), yield* Schema.encodeEffect(Pass)(pass));
      },
      (effect) => Effect.ignore(effect),
    ),
    rememberUnits: Effect.fnUntraced(
      function* rememberUnits(root: string, units: Inputs["units"]) {
        yield* write(installedFile(root), yield* Schema.encodeEffect(Installed)({ root, units }));
      },
      (effect) => Effect.ignore(effect),
    ),
  };
});

interface Passed {
  readonly key: string;
  readonly step: Step;
}

const ago = (milliseconds: number) => {
  const minutes = Math.floor(milliseconds / 60_000);
  return minutes < 120 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
};

export const openMemory = Effect.fn("CheckPasses.openMemory")(function* openMemory(options: {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly folder: string;
  readonly mode: "force" | "off" | "on";
  readonly root: string;
}) {
  const { folder, mode, root } = options;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const store = yield* openStore(folder);
  const env = stepEnvironment(options.env);
  const skipped = yield* Ref.make<readonly string[]>([]);
  const lastSight = yield* Ref.make(Option.none<Inputs>());
  const isOff = yield* Ref.make(mode === "off");

  const unlessUnprovable = Effect.fnUntraced(
    function* unlessUnprovable<A>(
      effect: Effect.Effect<A, Unprovable, ChildProcessSpawner.ChildProcessSpawner | Path.Path>,
    ) {
      return (yield* Ref.get(isOff)) ? Option.none<A>() : Option.some(yield* effect);
    },
    (effect) =>
      effect.pipe(
        Effect.catchTag("Unprovable", ({ reason }) =>
          Ref.set(isOff, true).pipe(
            Effect.andThen(Console.log(`Every step runs, and no pass is kept: ${reason}.`)),
            Effect.as(Option.none()),
          ),
        ),
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        Effect.provideService(Path.Path, path),
      ),
  );

  const on = yield* unlessUnprovable(machine(root, env));

  const look = unlessUnprovable(
    Effect.gen(function* look() {
      const known = yield* store.knownUnits(root);
      const inputs = yield* observe(root, env, known);
      if (JSON.stringify(known) !== JSON.stringify(inputs.units)) {
        yield* store.rememberUnits(root, inputs.units);
      }
      return inputs;
    }),
  );

  const keyOfStep = Effect.fnUntraced(function* keyOfStep(step: Step, inputs: Inputs) {
    const history =
      step.remember?.readsMigrationHistory === true
        ? yield* unlessUnprovable(migrationHistory(root, env))
        : Option.some<readonly string[]>([]);
    return Option.zipWith(history, on, (reads, machineParts) =>
      keyOf({
        args: step.args,
        env: keyedEnvironment(env),
        format: FORMAT,
        history: reads,
        installed: inputs.installed,
        on: machineParts,
        tree: inputs.tree,
      }),
    );
  });

  const keep = Effect.fnUntraced(function* keep(before: Inputs, passed: readonly Passed[]) {
    const after = yield* look;
    yield* Ref.set(lastSight, after);
    if (Option.isNone(after)) {
      return;
    }
    const at = yield* Clock.currentTimeMillis;
    for (const { key, step } of passed) {
      const changed =
        firstChange(before, after.value, step.remember?.rewrites ?? []) ??
        (Option.contains(yield* keyOfStep(step, after.value), key) ? undefined : "git's history");
      yield* changed === undefined
        ? store.remember({ at, key, root, step: step.name })
        : Console.log(`     ${step.name} passed, but ${changed} changed while it ran: not kept.`);
    }
    yield* store.prune;
  });

  const run = Effect.fn("CheckPasses.run")(function* run<E, R>(
    steps: readonly Step[],
    concurrency: number,
    runStep: RunStep<E, R>,
  ) {
    const remembers = steps.some((step) => step.remember !== undefined);
    const last = yield* Ref.getAndSet(lastSight, Option.none());
    const before = remembers ? yield* Option.isSome(last) ? Effect.succeed(last) : look : last;
    const passed = yield* Ref.make<readonly Passed[]>([]);
    const ranAny = yield* Ref.make(false);
    yield* Effect.forEach(
      steps,
      Effect.fnUntraced(function* runUnlessPassed(step) {
        const found =
          Option.isSome(before) && step.remember !== undefined
            ? yield* keyOfStep(step, before.value)
            : Option.none<string>();
        if (Option.isNone(found)) {
          yield* Ref.set(ranAny, true);
          yield* runStep(step);
          return;
        }
        const key = found.value;
        const earlier = mode === "force" ? Option.none() : yield* store.find(key);
        if (Option.isSome(earlier)) {
          const now = yield* Clock.currentTimeMillis;
          yield* Console.log(
            `same ${step.name}: passed on these exact inputs ${ago(now - earlier.value.at)}, in ${earlier.value.root}`,
          );
          yield* Ref.update(skipped, (names) => [...names, step.name]);
          return;
        }
        yield* Ref.set(ranAny, true);
        yield* (yield* runStep(step, env))
          ? Ref.update(passed, (all) => [...all, { key, step }])
          : store.forget(key);
      }),
      { concurrency, discard: true },
    );
    const ran = yield* Ref.get(passed);
    if (Option.isSome(before) && ran.length > 0) {
      yield* keep(before.value, ran);
    } else if (!(yield* Ref.get(ranAny))) {
      yield* Ref.set(lastSight, before);
    }
  });

  return { run, skipped: Ref.get(skipped) };
});
