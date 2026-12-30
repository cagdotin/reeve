// @effect-diagnostics-next-line nodeBuiltinImport:off -- the tree is copied with cpSync's filter and verbatimSymlinks, which FileSystem.copy does not have.
import { cpSync } from "node:fs";
import { availableParallelism } from "node:os";
import { parseArgs } from "node:util";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Clock, Console, Effect, FileSystem, Path, Queue, Schema, Stream, pipe } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { DEFAULT_RUNS, DEFAULT_SEED } from "../packages/engine/test/properties/budget.ts";
import { KNOWN_BUGS } from "../packages/engine/test/properties/known-bugs/bugs.ts";
import type { KnownBug } from "../packages/engine/test/properties/known-bugs/bugs.ts";

class BenchmarkFailed extends Schema.TaggedError<
  BenchmarkFailed,
  { readonly brand: unique symbol }
>()("BenchmarkFailed", { reason: Schema.String }) {
  override get message(): string {
    return this.reason;
  }
}

const failed = (reason: string) => new BenchmarkFailed({ reason });

const PROPERTIES = "packages/engine/test/properties";

const SUITE_TEST = "the ledger under random operations";

const { values: options } = parseArgs({
  options: {
    commit: { type: "string" },
    runs: { type: "string", default: "300" },
    seeds: { type: "string" },
    only: { type: "string" },
    jobs: { type: "string", default: String(Math.min(6, availableParallelism() - 1)) },
  },
});

const runs = Number(options.runs);

const jobs = Number(options.jobs);

const Report = Schema.Struct({
  testResults: Schema.Array(
    Schema.Struct({
      message: Schema.optionalKey(Schema.String),
      assertionResults: Schema.Array(
        Schema.Struct({
          fullName: Schema.String,
          status: Schema.String,
          failureMessages: Schema.Array(Schema.String),
        }),
      ),
    }),
  ),
}).annotate({ description: "The part of Vitest's JSON report the benchmark reads." });

const decodeReport = Schema.decodeEffect(Schema.fromJsonString(Report));

type Verdict =
  | { readonly caught: false }
  | { readonly caught: true; readonly by: string; readonly after: number };

type Caught = Extract<Verdict, { readonly caught: true }>;

const caughtOnly = (verdicts: readonly Verdict[]): Caught[] =>
  verdicts.flatMap((verdict) => (verdict.caught ? [verdict] : []));

interface BugResult {
  readonly bug: KnownBug;
  readonly verdicts: readonly Verdict[];
}

const whatFailed = (message: string) => {
  const got = /\nShrunk \d+ time\(s\)\nGot (?<error>.*)/u.exec(message)?.groups?.error;

  return got === undefined
    ? undefined
    : (/Rule \d+.*/u.exec(got)?.[0] ?? `operation failed: ${got.slice(0, 90)}`);
};

const verdictOf = Effect.fnUntraced(function* verdictOf(message: string) {
  const after = /Property failed after (?<runs>\d+) tests/u.exec(message)?.groups?.runs;

  if (after === undefined) {
    return yield* failed(`The suite failed by itself:\n${message.slice(0, 2000)}`);
  }

  const by = whatFailed(message);

  if (by === undefined) {
    return yield* failed(`No error in the report:\n${message.slice(0, 2000)}`);
  }

  return { caught: true, by, after: Number(after) } satisfies Verdict;
});

const table = (rows: readonly (readonly string[])[]) => {
  const [header = []] = rows;

  const widths = header.map((_, column) =>
    Math.max(...rows.map((row) => row[column]?.length ?? 0)),
  );

  return rows
    .map((row) =>
      row
        .map((cell, column) => cell.padEnd(widths[column] ?? 0))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
};

const outcomeOf = ({ bug, verdicts }: BugResult) => {
  const caught = caughtOnly(verdicts).length;

  if (caught === 0) {
    return bug.unreachable === undefined ? "MISSED" : "unreachable";
  }

  return caught === verdicts.length ? "caught" : `caught on ${caught}/${verdicts.length}`;
};

const rowOf = (result: BugResult) => {
  const { bug, verdicts } = result;
  const [first] = verdicts;
  const [firstCaught] = caughtOnly(verdicts);

  return [
    bug.id,
    outcomeOf(result),
    verdicts.map((each) => (each.caught ? String(each.after) : "-")).join(" "),
    first?.caught === true && first.after <= DEFAULT_RUNS ? "yes" : "no",
    firstCaught?.by.slice(0, 80) ?? "",
  ];
};

const INPUTS_IT_DOES_NOT_KNOW = ["confirmReconciled"];

const SKIPPED_IN_A_COPY = new Set(["dist", "release", ".vite", ".turbo"]);

const makeBenchmark = Effect.gen(function* makeBenchmark() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const repo = path.join(import.meta.dirname, "..");

  const removeTree = (folder: string) => fs.remove(folder, { recursive: true, force: true });

  const temporaryFolder = Effect.acquireRelease(
    fs
      .makeTempDirectory({ prefix: "reeve-benchmark-" })
      .pipe(Effect.flatMap((folder) => fs.realPath(folder))),
    (folder) => Effect.orDie(removeTree(folder)),
  );

  const run = Effect.fnUntraced(function* run(
    program: string,
    args: readonly string[],
    cwd: string,
  ) {
    const handle = yield* spawner.spawn(ChildProcess.make(program, args, { cwd, stdin: "ignore" }));

    const [stdout, stderr, status] = yield* Effect.all(
      [
        Stream.mkString(Stream.decodeText(handle.stdout)),
        Stream.mkString(Stream.decodeText(handle.stderr)),
        handle.exitCode,
      ],
      { concurrency: "unbounded" },
    );

    return { status, stdout, stderr };
  }, Effect.scoped);

  const vitest = Effect.fnUntraced(function* vitest(
    root: string,
    files: readonly string[],
    env: Readonly<Record<string, string>> = {},
  ) {
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-report-" });
    const report = path.join(folder, "report.json");

    yield* spawner.exitCode(
      ChildProcess.make(
        process.execPath,
        [
          path.join(root, "node_modules/vitest/vitest.mjs"),
          "run",
          ...files,
          "--reporter=json",
          `--outputFile=${report}`,
        ],
        {
          cwd: root,
          env: { TZ: "UTC", ...env },
          extendEnv: true,
          stdin: "ignore",
          stdout: "ignore",
          stderr: "ignore",
        },
      ),
    );

    if (!(yield* fs.exists(report))) {
      return yield* failed(`Vitest wrote no report in ${root}`);
    }

    const { testResults } = yield* decodeReport(yield* fs.readFileString(report));

    const broken = testResults.find(
      ({ assertionResults, message = "" }) => assertionResults.length === 0 && message !== "",
    );

    if (broken !== undefined) {
      return yield* failed(`A test file did not load:\n${broken.message}`);
    }

    return testResults.flatMap((file) => file.assertionResults);
  }, Effect.scoped);

  const runSuite = Effect.fnUntraced(function* runSuite(root: string, seed: number) {
    const results = yield* vitest(root, [`${PROPERTIES}/properties.test.ts`], {
      REEVE_PROPERTY_RUNS: String(runs),
      REEVE_PROPERTY_SEED: String(seed),
      REEVE_PROPERTY_SHRINK: "0",
    });

    const suite = results.find((each) => each.fullName.includes(SUITE_TEST));

    if (suite === undefined) {
      return yield* failed(`The suite did not run in ${root}`);
    }

    const verdict: Verdict =
      suite.status === "passed"
        ? { caught: false }
        : yield* verdictOf(suite.failureMessages.join("\n"));

    return verdict;
  });

  const proofFails = Effect.fnUntraced(function* proofFails(root: string, { proof }: KnownBug) {
    const results = yield* vitest(root, [proof.file]);
    const named = results.filter((each) => each.fullName.includes(proof.test));

    if (named.length === 0) {
      return yield* failed(`No test named "${proof.test}" in ${proof.file}`);
    }

    return named.some((each) => each.status === "failed");
  });

  const copyTree = Effect.fnUntraced(function* copyTree(root: string) {
    yield* Effect.sync(() => {
      cpSync(path.join(repo, "packages"), path.join(root, "packages"), {
        recursive: true,
        verbatimSymlinks: true,
        filter: (source) => !SKIPPED_IN_A_COPY.has(path.basename(source)),
      });
    });

    for (const file of [
      "package.json",
      "pnpm-workspace.yaml",
      "tsconfig.json",
      "vitest.config.ts",
    ]) {
      yield* fs.copyFile(path.join(repo, file), path.join(root, file));
    }

    yield* fs.symlink(path.join(repo, "node_modules"), path.join(root, "node_modules"));
  });

  const gitApply = (root: string, patch: string, ...flags: readonly string[]) =>
    run("git", ["apply", ...flags, path.join(root, PROPERTIES, "known-bugs", patch)], root);

  const measure = Effect.fnUntraced(function* measure(
    root: string,
    bug: KnownBug,
    seeds: readonly number[],
  ) {
    const applied = yield* gitApply(root, bug.patch);

    if (applied.status !== 0) {
      return yield* failed(`${bug.id}: ${bug.patch} no longer applies:\n${applied.stderr}`);
    }

    if (!(yield* proofFails(root, bug))) {
      return yield* failed(`${bug.id}: ${bug.patch} applied, but "${bug.proof.test}" still passes`);
    }

    const verdicts = yield* pipe(
      seeds,
      Effect.forEach((seed) => runSuite(root, seed)),
    );

    const reverted = yield* gitApply(root, bug.patch, "-R");

    if (reverted.status !== 0) {
      return yield* failed(`${bug.id}: could not take it out of the copy`);
    }

    yield* Console.log(`  ${bug.id}: done`);

    return { bug, verdicts } satisfies BugResult;
  });

  const checkCleanCopy = Effect.fnUntraced(function* checkCleanCopy(
    root: string,
    bugs: readonly KnownBug[],
    seeds: readonly number[],
  ) {
    const clean = yield* Effect.all(
      seeds.map((seed) => runSuite(root, seed)),
      { concurrency: "unbounded" },
    );

    const failing = clean.find((verdict) => verdict.caught);

    if (failing !== undefined) {
      return yield* failed(`The suite fails with no bug put back: ${JSON.stringify(failing)}`);
    }

    for (const file of new Set(bugs.map((bug) => bug.proof.file))) {
      const results = yield* vitest(root, [file]);
      const bad = results.find((each) => each.status === "failed");

      if (bad !== undefined) {
        return yield* failed(`A proof fails with no bug: ${bad.fullName}`);
      }
    }

    return yield* Effect.void;
  });

  const benchmarkKnownBugs = Effect.gen(function* benchmarkKnownBugs() {
    const seeds = (options.seeds ?? String(DEFAULT_SEED)).split(",").map(Number);
    const wanted = options.only?.split(",");
    const bugs = KNOWN_BUGS.filter((bug) => wanted === undefined || wanted.includes(bug.id));
    const roots = yield* Effect.replicateEffect(temporaryFolder, Math.min(jobs, bugs.length));
    const [firstRoot] = roots;

    if (firstRoot === undefined) {
      return yield* failed(`No known bug to measure: --only ${options.only}, --jobs ${jobs}`);
    }

    yield* Effect.forEach(roots, copyTree, { discard: true });

    yield* Console.log(
      `Clean copy: the suite at ${runs} runs on seed(s) ${seeds.join(", ")}, and every proof.`,
    );
    yield* checkCleanCopy(firstRoot, bugs, seeds);
    yield* Console.log(`Clean. Now ${bugs.length} bugs, ${jobs} at a time.\n`);

    const freeRoots = yield* Queue.unbounded<string>();
    yield* Queue.offerAll(freeRoots, roots);

    const results = yield* Effect.all(
      bugs.map((bug) =>
        Effect.acquireUseRelease(
          Queue.take(freeRoots),
          (root) => measure(root, bug, seeds),
          (root) => Queue.offer(freeRoots, root),
        ),
      ),
      { concurrency: roots.length },
    );

    yield* Console.log(
      `\n${table([["bug", "result", `runs to catch, per seed (budget ${runs})`, `first seed within ${DEFAULT_RUNS}`, "first caught by"], ...results.map(rowOf)])}\n`,
    );

    for (const bug of bugs) {
      yield* Console.log(`${bug.id}: ${bug.bug}`);
    }

    for (const { bug } of results) {
      if (bug.unreachable !== undefined) {
        yield* Console.log(`\n${bug.id} is unreachable: ${bug.unreachable}.`);
      }
    }

    const caught = results.filter(({ verdicts }) => caughtOnly(verdicts).length > 0);
    yield* Console.log(
      `\nCaught ${caught.length} of ${results.length}. Every patch applied and its test failed.`,
    );

    return !results.some(
      ({ bug, verdicts }) =>
        bug.unreachable === undefined && verdicts.some((verdict) => !verdict.caught),
    );
  });

  const adaptSuite = Effect.fnUntraced(function* adaptSuite(root: string) {
    const world = path.join(root, PROPERTIES, "world.ts");
    const text = yield* fs.readFileString(world);
    const door = "    call: home.call,\n";

    if (!text.includes(door)) {
      return yield* failed(`${door.trim()} is no longer in world.ts`);
    }

    return yield* fs.writeFileString(
      world,
      text.replace(
        door,
        `    call: (name: string, input: Record<string, unknown> = {}) =>
      home.call(name, Object.fromEntries(Object.entries(input).filter(
        ([key]) => !${JSON.stringify(INPUTS_IT_DOES_NOT_KNOW)}.includes(key),
      ))),\n`,
      ),
    );
  });

  const runOrFail = Effect.fnUntraced(function* runOrFail(
    command: string,
    args: readonly string[],
    cwd: string,
  ) {
    const done = yield* run(command, args, cwd);

    return yield* done.status === 0
      ? Effect.void
      : failed(`${command} ${args.join(" ")} failed:\n${done.stdout}\n${done.stderr}`);
  });

  const worktreeOf = Effect.fnUntraced(function* worktreeOf(commit: string) {
    const root = yield* temporaryFolder;
    yield* Console.log(`A worktree of ${commit} at ${root}.`);

    yield* Effect.acquireRelease(
      removeTree(root).pipe(
        Effect.andThen(runOrFail("git", ["worktree", "add", "--detach", root, commit], repo)),
      ),
      () =>
        run("git", ["worktree", "remove", "--force", root], repo).pipe(
          Effect.andThen(run("git", ["worktree", "prune"], repo)),
          Effect.orDie,
        ),
    );

    return root;
  });

  const benchmarkCommit = Effect.fnUntraced(function* benchmarkCommit(commit: string) {
    const seedCount = Number(options.seeds ?? 10);
    const seeds = Array.from({ length: seedCount }, (_, index) => DEFAULT_SEED + index);
    const root = yield* worktreeOf(commit);
    yield* runOrFail("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], root);
    yield* removeTree(path.join(root, PROPERTIES));
    yield* Effect.sync(() => {
      cpSync(path.join(repo, PROPERTIES), path.join(root, PROPERTIES), {
        recursive: true,
        filter: (source) => !source.endsWith("known-bugs"),
      });
    });
    yield* adaptSuite(root);
    const fastCheck = path.join(root, "node_modules/fast-check");

    if (!(yield* fs.exists(fastCheck))) {
      yield* fs.symlink(yield* fs.realPath(path.join(repo, "node_modules/fast-check")), fastCheck);
    }

    yield* Console.log(`Today's suite, ${runs} runs at most, ${seeds.length} seeds:\n`);

    const verdicts = yield* Effect.all(
      seeds.map((seed) => runSuite(root, seed)),
      { concurrency: Math.max(1, Math.min(jobs, seeds.length)) },
    );

    const firsts = new Map<string, number>();

    for (const verdict of verdicts) {
      const by = verdict.caught
        ? verdict.by.replace(/^(?<rule>Rule \d+).*/u, "$<rule>")
        : "nothing";

      firsts.set(by, (firsts.get(by) ?? 0) + 1);
    }

    const rows = verdicts.map((verdict, index) => [
      String(seeds[index]),
      verdict.caught ? String(verdict.after) : "-",
      verdict.caught ? verdict.by.slice(0, 90) : "passed",
    ]);

    yield* Console.log(table([["seed", "after runs", "first failure"], ...rows]));
    yield* Console.log(
      `\nFirst failures: ${[...firsts].map(([by, n]) => `${by} x${n}`).join(", ")}`,
    );

    return true;
  });

  return { benchmarkKnownBugs, benchmarkCommit };
});

const main = Effect.gen(function* main() {
  const started = yield* Clock.currentTimeMillis;
  const { benchmarkKnownBugs, benchmarkCommit } = yield* makeBenchmark;

  const fine = yield* options.commit === undefined
    ? benchmarkKnownBugs
    : benchmarkCommit(options.commit);

  const finished = yield* Clock.currentTimeMillis;
  yield* Console.log(`\n${Math.round((finished - started) / 1000)} s.`);

  return fine;
});

const exitWith = (code: number) =>
  Effect.sync(() => {
    process.exitCode = code;
  });

NodeRuntime.runMain(
  main.pipe(
    Effect.scoped,
    Effect.matchEffect({
      onFailure: (failure) => Console.error(failure.message).pipe(Effect.andThen(exitWith(1))),
      onSuccess: (fine) => exitWith(fine ? 0 : 1),
    }),
    Effect.provide(NodeServices.layer),
  ),
);
