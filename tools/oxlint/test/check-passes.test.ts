import { NodeServices } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Option, Path, Ref } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { TestClock } from "effect/testing";

import { stepEnvironment } from "../../../scripts/check-inputs.ts";
import { openMemory } from "../../../scripts/check-passes.ts";
import type { Step } from "../../../scripts/check-passes.ts";
import { runCommand } from "../../../scripts/run-command.ts";

const CLEAN = "export const total = 1;\n";

const PLANTED = "export const total = 2;\n";

const SOURCE = "packages/engine/src/total.ts";

const PACKAGE = "node_modules/.pnpm/left@1.0.0/node_modules/left";

const MIGRATION = "packages/engine/drizzle/0000/migration.sql";

const TOOLS = ["drizzle-kit", "effect-tsgo", "oxfmt", "oxlint", "tsc"];

const check: Step = { name: "check", args: ["check"], remember: {} };

type Failure = Effect.Error<ReturnType<FileSystem.FileSystem["writeFileString"]>>;

const scratch = Effect.gen(function* scratch() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix: "reeve-passes-" }));
  const env = stepEnvironment(process.env);
  const first = path.join(home, "first");
  const second = path.join(home, "second");
  const folder = path.join(home, "cache");

  const write = Effect.fnUntraced(function* write(root: string, name: string, text: string) {
    const file = path.join(root, name);
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, text);
  });

  const git = (cwd: string, ...args: readonly string[]) =>
    runCommand("git", ["-c", "user.name=t", "-c", "user.email=t@t.test", ...args], { cwd, env });

  const install = Effect.fnUntraced(function* install(root: string) {
    yield* write(root, `${PACKAGE}/index.js`, "left");
    yield* fs.symlink(".pnpm/left@1.0.0/node_modules/left", path.join(root, "node_modules/left"));
    for (const tool of TOOLS) {
      yield* write(root, `node_modules/.bin/${tool}`, tool);
    }
  });

  yield* write(first, ".gitignore", "node_modules/\ndist/\n.audit/\n");
  yield* write(first, "pnpm-lock.yaml", "left: 1.0.0\n");
  yield* write(first, MIGRATION, "SELECT 1;\n");
  yield* write(first, SOURCE, CLEAN);
  yield* git(first, "init", "--quiet", "--template=");
  yield* git(first, "add", "--all");
  yield* git(first, "commit", "--quiet", "--message=start");
  yield* install(first);
  const addWorktree = git(first, "worktree", "add", "--quiet", "--detach", second).pipe(
    Effect.andThen(install(second)),
    Effect.as(second),
  );

  const bin = path.join(home, "bin");
  const installNode = Effect.fnUntraced(function* installNode(version: string) {
    yield* write(bin, "node", `#!/bin/sh\necho ${version}\n`);
    yield* fs.chmod(path.join(bin, "node"), 0o755);
  });
  yield* installNode("v26.10.0");
  const environment = { ...env, PATH: `${bin}:${env.PATH ?? ""}` };

  const run = Effect.fnUntraced(function* run(
    options: {
      readonly during?: Effect.Effect<unknown, Failure>;
      readonly env?: Readonly<Record<string, string>>;
      readonly force?: boolean;
      readonly root?: string;
      readonly step?: Step;
    } = {},
  ) {
    const root = options.root ?? first;
    const result = yield* Ref.make("nothing ran");
    const memory = yield* openMemory({
      env: { ...environment, ...options.env },
      folder,
      mode: options.force === true ? "force" : "on",
      root,
    });
    yield* memory.run([options.step ?? check], 1, () =>
      Effect.gen(function* lookForTheBug() {
        const passed = (yield* fs.readFileString(path.join(root, SOURCE))) === CLEAN;
        const isBroken = yield* fs.exists(path.join(home, "broken"));
        yield* options.during ?? Effect.void;
        yield* Ref.set(result, passed && !isBroken ? "passed" : "failed");
        return passed && !isBroken;
      }),
    );
    return (yield* memory.skipped).length > 0 ? "remembered" : yield* Ref.get(result);
  });

  const passes = fs.readDirectory(path.join(folder, "passes")).pipe(
    Effect.map((names) => names.map((name) => path.join(folder, "passes", name))),
    Effect.orElseSucceed((): string[] => []),
  );
  return { addWorktree, first, folder, fs, git, home, installNode, passes, path, run, write };
});

type Scratch = Effect.Success<typeof scratch>;

const changes = {
  "a tracked file": ({ first, write }) => write(first, ".gitignore", "node_modules/\ndist/\n"),
  "a tracked file, keeping its size and time": Effect.fnUntraced(function* keepSizeAndTime({
    first,
    fs,
    path,
    write,
  }: Scratch) {
    const file = path.join(first, MIGRATION);
    const { mtime } = yield* fs.stat(file);
    const time = Option.getOrThrow(mtime);
    yield* write(first, MIGRATION, "SELECT 2;\n");
    yield* fs.utimes(file, time, time);
  }),
  "a file git was told not to look at": ({ first, git, write }) =>
    git(first, "update-index", "--assume-unchanged", MIGRATION).pipe(
      Effect.andThen(write(first, MIGRATION, "SELECT 2;\n")),
    ),
  "a file that is gone": ({ first, fs, path }) => fs.remove(path.join(first, MIGRATION)),
  "a file made executable": ({ first, fs, path }) => fs.chmod(path.join(first, MIGRATION), 0o755),
  "a new file": ({ first, write }) => write(first, "packages/engine/src/new.ts", CLEAN),
  "the lockfile": ({ first, write }) => write(first, "pnpm-lock.yaml", "left: 1.0.1\n"),
  "an installed package": ({ first, write }) => write(first, `${PACKAGE}/index.js`, "lift"),
  "a package installed in place of another": Effect.fnUntraced(function* installAnother({
    first,
    fs,
    path,
    write,
  }: Scratch) {
    const link = path.join(first, "node_modules/left");
    yield* write(first, "node_modules/.pnpm/left@2.0.0/node_modules/left/index.js", "left");
    yield* fs.remove(link);
    yield* fs.symlink(".pnpm/left@2.0.0/node_modules/left", link);
  }),
} satisfies Readonly<
  Record<
    string,
    (made: Scratch) => Effect.Effect<unknown, Failure, ChildProcessSpawner.ChildProcessSpawner>
  >
>;

layer(NodeServices.layer)("a pass is remembered", (it) => {
  it.effect("for the same inputs, in this checkout and in another worktree", () =>
    Effect.gen(function* sameInputs() {
      const { addWorktree, run } = yield* scratch;
      const second = yield* addWorktree;
      expect(yield* run()).toBe("passed");
      expect(yield* run()).toBe("remembered");
      expect(yield* run({ root: second })).toBe("remembered");
      expect(yield* run({ env: { CLAUDE_SESSION: "another" } })).toBe("remembered");
      expect(yield* run({ env: { REEVE_HEAVY_NAME: "git commit", REEVE_SLOT: "0" } })).toBe(
        "remembered",
      );
    }),
  );

  for (const [what, change] of Object.entries(changes)) {
    it.effect(`but not after a change to ${what}`, () =>
      Effect.gen(function* changed() {
        const made = yield* scratch;
        yield* made.run();
        yield* change(made);
        expect(yield* made.run()).toBe("passed");
      }),
    );
  }

  it.effect("but not for other arguments, another Node or another time zone", () =>
    Effect.gen(function* otherWays() {
      const { installNode, run } = yield* scratch;
      yield* run();
      expect(yield* run({ step: { ...check, args: ["check", "--all"] } })).toBe("passed");
      expect(yield* run({ env: { TZ: "Pacific/Kiritimati" } })).toBe("passed");
      yield* installNode("v26.99.0");
      expect(yield* run()).toBe("passed");
      yield* installNode("v26.10.0");
      expect(yield* run()).toBe("remembered");
    }),
  );

  it.effect("and a bug planted after it is caught", () =>
    Effect.gen(function* plantedBug() {
      const { addWorktree, first, run, write } = yield* scratch;
      const second = yield* addWorktree;
      yield* run();
      yield* write(second, SOURCE, PLANTED);
      expect(yield* run({ root: second })).toBe("failed");
      expect(yield* run({ root: second })).toBe("failed");
      yield* write(first, SOURCE, PLANTED);
      expect(yield* run()).toBe("failed");
    }),
  );

  it.effect("until a forced run of the same inputs fails", () =>
    Effect.gen(function* forced() {
      const { home, passes, run, write } = yield* scratch;
      yield* run();
      expect(yield* run({ force: true })).toBe("passed");
      yield* write(home, "broken", "");
      expect(yield* run()).toBe("remembered");
      expect(yield* run({ force: true })).toBe("failed");
      expect(yield* run()).toBe("failed");
      expect(yield* passes).toEqual([]);
    }),
  );

  it.effect("only when no file changed while the step ran", () =>
    Effect.gen(function* changedMeanwhile() {
      const { first, run, write } = yield* scratch;
      const plantAndTakeBack = write(first, SOURCE, PLANTED).pipe(
        Effect.andThen(write(first, SOURCE, CLEAN)),
      );
      expect(yield* run({ during: plantAndTakeBack })).toBe("passed");
      expect(yield* run({ during: write(first, "left-behind.ts", CLEAN) })).toBe("passed");
      expect(yield* run()).toBe("passed");
      expect(yield* run()).toBe("remembered");
    }),
  );

  it.effect("though a compiler set its own permissions again", () =>
    Effect.gen(function* ownPermissions() {
      const { first, fs, path, run, write } = yield* scratch;
      const store = "node_modules/.pnpm/@effect+tsgo-arm64@1.0.0/node_modules/tsgo";
      const compiler = path.join(first, store, "tsc");
      yield* write(first, `${store}/tsc`, "compiler");
      yield* fs.chmod(compiler, 0o755);
      yield* fs.symlink(
        ".pnpm/@effect+tsgo-arm64@1.0.0/node_modules/tsgo",
        `${first}/node_modules/tsgo`,
      );
      expect(yield* run({ during: fs.chmod(path.join(first, PACKAGE, "index.js"), 0o644) })).toBe(
        "passed",
      );
      expect(yield* run({ during: write(first, `${store}/tsc`, "another") })).toBe("passed");
      expect(yield* run({ during: fs.chmod(compiler, 0o755) })).toBe("passed");
      expect(yield* run()).toBe("remembered");
    }),
  );

  it.effect("though it rewrote a file it is known to rewrite", () =>
    Effect.gen(function* ownRewrites() {
      const { first, run, write } = yield* scratch;
      const step: Step = { ...check, remember: { rewrites: [SOURCE] } };
      const rewrite = write(first, SOURCE, CLEAN);
      expect(yield* run({ during: rewrite })).toBe("passed");
      expect(yield* run({ during: rewrite, step })).toBe("passed");
      expect(yield* run({ step })).toBe("remembered");
    }),
  );

  it.effect("unless a file that git ignores could be read", () =>
    Effect.gen(function* ignoredFiles() {
      const { first, run, write } = yield* scratch;
      yield* write(first, ".audit/log.tsv", "");
      yield* run();
      expect(yield* run()).toBe("remembered");
      yield* write(first, "packages/engine/dist/total.js", CLEAN);
      expect(yield* run()).toBe("passed");
      expect(yield* run()).toBe("passed");
    }),
  );

  it.effect("unless this clone hides files that .gitignore does not", () =>
    Effect.gen(function* hiddenFiles() {
      const { first, run, write } = yield* scratch;
      yield* run();
      yield* write(first, ".git/info/exclude", "hidden.ts\n");
      expect(yield* run()).toBe("remembered");
      yield* write(first, "hidden.ts", PLANTED);
      expect(yield* run()).toBe("passed");
      expect(yield* run()).toBe("passed");
    }),
  );

  it.effect("with the committed migrations, for a step that compares them", () =>
    Effect.gen(function* migrations() {
      const { first, git, run, write } = yield* scratch;
      const step: Step = { ...check, remember: { readsMigrationHistory: true } };
      yield* write(first, MIGRATION, "SELECT 2;\n");
      yield* run({ step });
      yield* run();
      expect(yield* run({ step })).toBe("remembered");
      yield* git(first, "commit", "--all", "--quiet", "--message=change");
      expect(yield* run({ step })).toBe("passed");
      expect(yield* run()).toBe("remembered");
    }),
  );

  it.effect("but a damaged or foreign record is not believed", () =>
    Effect.gen(function* damaged() {
      const { fs, passes, run } = yield* scratch;
      yield* run();
      const [pass = ""] = yield* passes;
      const text = yield* fs.readFileString(pass);
      for (const damage of ["", text.slice(0, 20), "{}", text.replace(/"key":"./u, '"key":"x')]) {
        yield* fs.writeFileString(pass, damage);
        expect(yield* run()).toBe("passed");
        expect(yield* run()).toBe("remembered");
      }
    }),
  );

  it.effect("and damaged notes about installed packages are made again", () =>
    Effect.gen(function* damagedNotes() {
      const { folder, fs, path, run } = yield* scratch;
      yield* run();
      const installed = path.join(folder, "installed");
      const [notes = ""] = yield* fs.readDirectory(installed);
      yield* fs.writeFileString(path.join(installed, notes), '{"root":');
      expect(yield* run()).toBe("remembered");
    }),
  );

  it.effect("when several checkouts write at once", () =>
    Effect.gen(function* concurrentWriters() {
      const { addWorktree, passes, run } = yield* scratch;
      const second = yield* addWorktree;
      const runs = yield* Effect.all([run(), run({ root: second }), run()], {
        concurrency: "unbounded",
      });
      expect(runs).not.toContain("failed");
      expect(yield* passes).toHaveLength(1);
      expect(yield* run()).toBe("remembered");
    }),
  );

  it.effect("for a week, and is then removed", () =>
    Effect.gen(function* aWeek() {
      const { fs, passes, run } = yield* scratch;
      const week = 7 * 24 * 60 * 60 * 1000;
      const old: Step = { ...check, args: ["check", "--old"] };
      yield* run({ step: old });
      const [pass = ""] = yield* passes;
      const written = Option.getOrThrow((yield* fs.stat(pass)).mtime).getTime();
      yield* fs.utimes(pass, (written - week) / 1000 - 1, (written - week) / 1000 - 1);
      yield* TestClock.setTime(written);
      yield* run();
      expect(yield* passes).toHaveLength(1);
      expect(yield* passes).not.toContain(pass);
      expect(yield* run()).toBe("remembered");
      yield* TestClock.setTime(written + week + 1);
      expect(yield* run()).toBe("passed");
    }),
  );
});
