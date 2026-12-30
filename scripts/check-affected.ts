import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Clock, Config, Console, Effect, FileSystem, Path, Ref, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { needsProperties, planFor, readGraph } from "./affected.ts";
import type { Plan } from "./affected.ts";

class CheckFailed extends Schema.TaggedError<CheckFailed, { readonly brand: unique symbol }>()(
  "CheckFailed",
  { steps: Schema.Array(Schema.String) },
) {
  override get message() {
    return `${this.steps.join(", ")} failed. A failed step says why above. Fix: correct the code and rerun \`pnpm check:affected\`.`;
  }
}

interface Step {
  readonly name: string;
  readonly args: readonly string[];
}

const REACT = new Set(["apps/web", "packages/ui"]);

const OWN_PROJECT = new Set(["apps/landing", "apps/web-next", "packages/ui-next"]);

const STATIC_STEPS_AT_ONCE = 3;

const root = `${import.meta.dirname}/..`;

const capture = Effect.fn("CheckAffected.capture")(function* capture(
  program: string,
  args: readonly string[],
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  return yield* Effect.scoped(
    Effect.gen(function* collect() {
      const handle = yield* spawner.spawn(ChildProcess.make(program, args, { cwd: root }));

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

const staticSteps = (plan: Plan): readonly Step[] => {
  if (plan.full) {
    return [
      { name: "lockfile", args: ["lockfile:check"] },
      { name: "format", args: ["format:check"] },
      { name: "lint", args: ["lint"] },
      { name: "react doctor", args: ["react-doctor"] },
      { name: "types", args: ["typecheck"] },
    ];
  }

  const tools = plan.tools ? ["scripts", "tools"] : [];
  const react = plan.packages.filter((name) => REACT.has(name));
  const own = plan.packages.filter((name) => OWN_PROJECT.has(name));
  const linted = [...plan.packages.filter((name) => !react.includes(name)), ...tools];

  const inRootProject =
    plan.tools || plan.packages.some((name) => !react.includes(name) && !own.includes(name));

  return [
    { name: "format", args: ["format:check"] },
    ...(linted.length === 0
      ? []
      : [{ name: "lint", args: ["exec", "oxlint", "--deny-warnings", ...linted] }]),
    ...(react.length === 0
      ? []
      : [
          {
            name: "lint react",
            args: [
              "exec",
              "oxlint",
              "--config",
              "oxlint.react.config.ts",
              "--deny-warnings",
              ...react,
            ],
          },
          { name: "react doctor", args: ["react-doctor"] },
        ]),
    ...[...(inRootProject ? ["."] : []), ...react, ...own].map((project) => ({
      name: `types ${project}`,
      args: ["exec", "effect-tsgo", "tsc", "--noEmit", "-p", project],
    })),
  ];
};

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

const quiet = (text: string) =>
  text
    .split("\n")
    .filter((line) => !/: suggestion TS\d+:/u.test(line))
    .join("\n");

const main = Effect.gen(function* checkAffected() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const since = yield* Config.String("REEVE_CHECK_SINCE").pipe(Config.withDefault("origin/master"));
  const all = process.argv.includes("--all");
  const failed = yield* Ref.make<readonly string[]>([]);

  const run = Effect.fnUntraced(function* runStep({ name, args }: Step) {
    const start = yield* Clock.currentTimeMillis;
    const { status, text } = yield* capture("pnpm", args);
    const seconds = (((yield* Clock.currentTimeMillis) - start) / 1000).toFixed(1);
    yield* Console.log(`${status === 0 ? "ok  " : "FAIL"} ${name} ${seconds} s`);

    if (status !== 0) {
      yield* Console.log(quiet(text));
      yield* Ref.update(failed, (names) => [...names, name]);
    }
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

  yield* Effect.forEach(staticSteps(plan), run, {
    concurrency: STATIC_STEPS_AT_ONCE,
    discard: true,
  });

  yield* stopOnFailure;
  yield* run({
    name: "rules",
    args: ["check:rules", ...(plan.generated ? [] : ["--skip-generated"])],
  });

  yield* all ? run({ name: "landmines", args: ["check:landmines"] }) : Effect.void;
  yield* Effect.forEach(testSteps(plan, all && needsProperties(files)), run, { discard: true });

  if (needsProperties(files) && !all) {
    yield* Console.log("The property suite waits for `pnpm check:push`: the engine changed.");
  }

  return yield* stopOnFailure;
});

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)));
