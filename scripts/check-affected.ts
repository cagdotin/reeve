import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Clock, Config, Console, Effect, FileSystem, Path, Ref, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { needsProperties, planFor, readGraph, testsAmong } from "./affected.ts";
import type { Plan } from "./affected.ts";
import type { Environment } from "./check-inputs.ts";
import { openMemory } from "./check-passes.ts";
import type { Step } from "./check-passes.ts";

class CheckFailed extends Schema.TaggedError<CheckFailed, { readonly brand: unique symbol }>()(
  "CheckFailed",
  { steps: Schema.Array(Schema.String) },
) {
  override get message() {
    return `${this.steps.join(", ")} failed. A failed step says why above. Fix: correct the code and rerun \`pnpm check:affected\`.`;
  }
}

const OWN_PROJECT = new Set(["apps/landing", "apps/pi", "apps/web", "packages/ui"]);

const ALSO_IN_ROOT_PROJECT = "apps/pi";

const STATIC_STEPS_AT_ONCE = 3;

const ONE_AT_A_TIME = 1;

const REWRITTEN_BY_THE_GENERATORS = [
  ".agents/skills/reeve/",
  ".agents/skills/reeve/SKILL.md",
  "packages/contract/src/",
  "packages/contract/src/routes.gen.ts",
  "packages/engine/src/db/",
  "packages/engine/src/db/migrations.gen.ts",
];

const root = process.getBuiltinModule("node:fs").realpathSync(`${import.meta.dirname}/..`);

const capture = Effect.fn("CheckAffected.capture")(function* capture(
  program: string,
  args: readonly string[],
  env?: Environment,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* Effect.scoped(
    Effect.gen(function* collect() {
      const handle = yield* spawner.spawn(
        ChildProcess.make(program, args, env === undefined ? { cwd: root } : { cwd: root, env }),
      );
      const [text, status] = yield* Effect.all(
        [Stream.mkString(Stream.decodeText(handle.all)), handle.exitCode],
        { concurrency: "unbounded" },
      );
      return { status, text };
    }),
  );
});

const lines = Effect.fn("CheckAffected.gitLines")(function* gitLines(args: readonly string[]) {
  const { status, text } = yield* capture("git", args);
  if (status !== 0) {
    return yield* new CheckFailed({ steps: [`git ${args.join(" ")}: ${text.trim()}`] });
  }
  return text.split("\0").filter((file) => file !== "");
});

const unpushed = Effect.fn("CheckAffected.unpushed")(function* unpushed(ref: string) {
  const base = yield* capture("git", ["merge-base", ref, "HEAD"]);
  return base.status === 0
    ? yield* lines(["diff", "--name-only", "--no-renames", "-z", base.text.trim()])
    : ["pnpm-lock.yaml"];
});

const uncommitted = Effect.fn("CheckAffected.uncommitted")(function* uncommitted() {
  const changed = yield* lines(["diff", "--name-only", "--no-renames", "-z", "HEAD"]);
  const added = yield* lines(["ls-files", "--others", "--exclude-standard", "-z"]);
  return [...new Set([...changed, ...added])];
});

const lockfileWritesInTheRootSoItRunsAlone = (plan: Plan): readonly Step[] =>
  plan.full ? [{ name: "lockfile", args: ["lockfile:check"] }] : [];

const staticSteps = (plan: Plan): readonly Step[] => {
  if (plan.full) {
    return [
      { name: "format", args: ["format:check"], remember: {} },
      { name: "lint", args: ["lint"], remember: {} },
      { name: "types", args: ["typecheck"], remember: {} },
    ];
  }
  const tools = plan.tools ? ["scripts", "tools"] : [];
  const own = plan.packages.filter((name) => OWN_PROJECT.has(name));
  const linted = [...plan.packages, ...tools];
  const inRootProject =
    plan.tools ||
    plan.packages.some((name) => name === ALSO_IN_ROOT_PROJECT || !own.includes(name));
  return [
    { name: "format", args: ["format:check"], remember: {} },
    ...(linted.length === 0
      ? []
      : [
          {
            name: "lint",
            args: ["exec", "oxlint", "--deny-warnings", ...linted],
            remember: {},
          },
        ]),
    ...[...(inRootProject ? ["."] : []), ...own].map((project) => ({
      name: `types ${project}`,
      args: ["exec", "effect-tsgo", "tsc", "--noEmit", "-p", project],
      remember: {},
    })),
  ];
};

const ruleSteps = (plan: Plan, all: boolean): readonly Step[] => [
  {
    name: "rules",
    args: ["check:rules", ...(plan.generated ? [] : ["--skip-generated"])],
    remember: { readsMigrationHistory: true, rewrites: REWRITTEN_BY_THE_GENERATORS },
  },
  ...(all ? [{ name: "landmines", args: ["check:landmines"], remember: {} }] : []),
];

const testSteps = (plan: Plan, properties: boolean): readonly Step[] => [
  ...(plan.full || plan.tests.length > 0
    ? [
        {
          name: "tests",
          args: ["test", "--passWithNoTests", ...plan.tests],
        },
      ]
    : []),
  ...(plan.fence ? [{ name: "fence tests", args: ["test:fence"] }] : []),
  ...(properties
    ? [{ name: "properties", args: ["exec", "vitest", "run", "--project", "properties"] }]
    : []),
];

const editedTestSteps = (files: readonly string[]): readonly Step[] => {
  const { fence, tests } = testsAmong(files);
  return [
    ...(tests.length > 0
      ? [{ name: "edited tests", args: ["test", "--passWithNoTests", ...tests] }]
      : []),
    ...(fence.length > 0
      ? [{ name: "edited fence tests", args: ["test:fence", "--passWithNoTests", ...fence] }]
      : []),
  ];
};

const quiet = (text: string) =>
  text
    .split("\n")
    .filter((line) => !/: suggestion TS\d+:/u.test(line))
    .join("\n");

const cacheHome = Effect.gen(function* cacheHome() {
  const path = yield* Path.Path;
  const home = yield* Config.String("HOME");
  return yield* Config.String("XDG_CACHE_HOME").pipe(Config.withDefault(path.join(home, ".cache")));
});

const memoryMode = Effect.gen(function* memoryMode() {
  const ci = yield* Config.String("CI").pipe(Config.withDefault(""));
  const force = yield* Config.String("REEVE_CHECK_FORCE").pipe(Config.withDefault(""));
  if (ci !== "" && ci !== "false") {
    return "off";
  }
  return force === "" || force === "0" ? "on" : "force";
});

const main = Effect.gen(function* checkAffected() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const since = yield* Config.String("REEVE_CHECK_SINCE").pipe(Config.withDefault("origin/master"));
  const all = process.argv.includes("--all");
  const commit = process.argv.includes("--commit");
  const failed = yield* Ref.make<readonly string[]>([]);
  const runStep = Effect.fnUntraced(function* runStep({ name, args }: Step, env?: Environment) {
    const start = yield* Clock.currentTimeMillis;
    const { status, text } = yield* capture("pnpm", args, env);
    const seconds = (((yield* Clock.currentTimeMillis) - start) / 1000).toFixed(1);
    yield* Console.log(`${status === 0 ? "ok  " : "FAIL"} ${name} ${seconds} s`);
    if (status !== 0) {
      yield* Console.log(quiet(text));
      yield* Ref.update(failed, (names) => [...names, name]);
    }
    return status === 0;
  });

  const stopOnFailure = Effect.gen(function* stopOnFailure() {
    const steps = yield* Ref.get(failed);
    return steps.length === 0 ? yield* Effect.void : yield* new CheckFailed({ steps });
  });
  const files = yield* all ? unpushed(since) : uncommitted();
  if (files.length === 0 && !all) {
    return yield* Console.log("Nothing changed since HEAD.");
  }
  const tracked = yield* lines(["ls-files", "-z"]);
  const present = yield* Effect.filter(tracked, (file) => fs.exists(path.join(root, file)), {
    concurrency: 32,
  });
  const graph = yield* readGraph(root, present);
  const plan = planFor(graph, all ? ["pnpm-lock.yaml"] : files);
  yield* Console.log(
    plan.full
      ? `Checking everything${all ? "" : `: ${plan.why}`}.`
      : `${plan.why} reach ${plan.packages.join(", ") || "no package"}.`,
  );

  const memory = yield* openMemory({
    env: process.env,
    folder: path.join(yield* cacheHome, "reeve", "checks"),
    mode: yield* memoryMode,
    root,
  });
  yield* memory.run(lockfileWritesInTheRootSoItRunsAlone(plan), ONE_AT_A_TIME, runStep);
  yield* stopOnFailure;
  yield* memory.run(staticSteps(plan), STATIC_STEPS_AT_ONCE, runStep);
  yield* stopOnFailure;
  for (const step of ruleSteps(plan, all)) {
    yield* memory.run([step], ONE_AT_A_TIME, runStep);
  }
  const stillThere = new Set(present);
  const tests = commit
    ? editedTestSteps(files.filter((file) => stillThere.has(file)))
    : testSteps(plan, all && needsProperties(files));
  yield* memory.run(tests, ONE_AT_A_TIME, runStep);
  if (commit) {
    yield* Console.log(
      "A commit runs only the tests it edits. `pnpm check:affected` runs all that it can break, and the push runs every one.",
    );
  } else if (needsProperties(files) && !all) {
    yield* Console.log("The property suite waits for `pnpm check:push`: the engine changed.");
  }
  const skipped = yield* memory.skipped;
  if (skipped.length > 0) {
    yield* Console.log(
      `Not run again, already passed on the same inputs: ${skipped.join(", ")}. \`REEVE_CHECK_FORCE=1\` runs every step.`,
    );
  }
  return yield* stopOnFailure;
});

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)));
