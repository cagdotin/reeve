import { NodeServices } from "@effect/platform-node";
import {
  Cause,
  Config,
  Deferred,
  Effect,
  FileSystem,
  Option,
  Path,
  Schema,
  Scope,
  Stream,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const { readdirSync, readFileSync } = process.getBuiltinModule("node:fs");

const signalExitCodes = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

type Signal = keyof typeof signalExitCodes;

const isGone = (error: Error) =>
  "code" in error && (error.code === "ENOENT" || error.code === "ESRCH");

const reapNestedProcessGroups = (session: number) => {
  const groups = new Set<number>();

  for (const pid of readdirSync("/proc")) {
    if (!/^[1-9]\d*$/u.test(pid)) {
      continue;
    }

    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf-8");

      const [state, , group, sid] = stat.slice(stat.lastIndexOf(")") + 2).split(" ");

      const pgid = Number(group);

      if (Number(sid) === session && pgid > 0 && pgid !== session && state !== "Z") {
        groups.add(pgid);
      }
    } catch (error) {
      if (!(error instanceof Error && isGone(error))) {
        throw error;
      }
    }
  }

  for (const group of groups) {
    try {
      process.kill(-group, "SIGKILL");
    } catch (error) {
      if (!(error instanceof Error && isGone(error))) {
        throw error;
      }
    }
  }
};

class PrecommitError extends Schema.TaggedError<
  PrecommitError,
  { readonly brand: unique symbol }
>()("PrecommitError", { message: Schema.String }) {}

const listenForInterrupt = Effect.fnUntraced(function* listenForInterrupt() {
  const signal = yield* Deferred.make<Signal>();

  const listeners = (["SIGHUP", "SIGINT", "SIGTERM"] satisfies Signal[]).map((name) => ({
    name,
    receive: () => {
      Deferred.doneUnsafe(signal, Effect.succeed(name));
    },
  }));

  yield* Effect.acquireRelease(
    Effect.sync(() => {
      for (const { name, receive } of listeners) {
        process.on(name, receive);
      }
    }),
    () =>
      Effect.sync(() => {
        for (const { name, receive } of listeners) {
          process.off(name, receive);
        }
      }),
  );

  return signal;
});

const validate = Effect.fnUntraced(function* validate(signal: Deferred.Deferred<Signal>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const interrupted = Deferred.await(signal).pipe(
    Effect.flatMap((received) => new PrecommitError({ message: `Interrupted by ${received}` })),
  );

  const checkInterrupt = Effect.suspend(() =>
    Deferred.isDoneUnsafe(signal) ? interrupted : Effect.void,
  );

  const execute = Effect.fnUntraced(function* execute(
    program: string,
    args: readonly string[],
    options: ChildProcess.CommandOptions = {},
    outputMode: "capture" | "forward" | "inherit" = "capture",
  ) {
    yield* checkInterrupt;

    const cleanupScope = yield* Effect.scope;
    const capture = outputMode === "capture";
    const forwardStdout = outputMode === "forward";

    const output = yield* Effect.gen(function* runCommand() {
      const child = yield* spawner.spawn(
        ChildProcess.make(program, args, {
          stdin: capture || forwardStdout ? "ignore" : "inherit",
          stderr: "inherit",
          ...options,
          stdout: capture || forwardStdout ? "pipe" : "inherit",
          detached: true,
          forceKillAfter: "2 seconds",
        }),
      );

      const reapNested =
        process.platform === "linux" && program === "pnpm"
          ? Effect.sync(() => {
              reapNestedProcessGroups(child.pid);
            })
          : Effect.void;

      yield* Scope.addFinalizer(cleanupScope, reapNested);

      const stdout = Effect.suspend(() => {
        if (forwardStdout) {
          return Stream.runForEach(child.stdout, (chunk) =>
            Effect.callback<string, PrecommitError>((resume) => {
              process.stdout.write(chunk, (error) => {
                resume(error ? new PrecommitError({ message: error.message }) : Effect.succeed(""));
              });
            }),
          ).pipe(Effect.as(""));
        }

        return capture ? Stream.mkString(Stream.decodeText(child.stdout)) : Effect.succeed("");
      });

      const status = child.exitCode.pipe(
        Effect.tap(
          forwardStdout
            ? child.kill({ killSignal: "SIGKILL" }).pipe(Effect.ignore, Effect.andThen(reapNested))
            : Effect.void,
        ),
      );

      return yield* Effect.raceFirst(
        Effect.all({ status, text: stdout }, { concurrency: "unbounded" }),
        interrupted,
      );
    }).pipe(Effect.scoped);

    yield* checkInterrupt;

    if (output.status !== 0) {
      return yield* new PrecommitError({
        message: `${program} ${args.join(" ")} exited ${output.status}`,
      });
    }

    return output.text.trimEnd();
  }, Effect.scoped);

  const git = (args: readonly string[], options?: ChildProcess.CommandOptions) =>
    execute("git", ["--no-optional-locks", ...args], options);

  const gitPath = (name: string) =>
    git(["rev-parse", "--path-format=absolute", "--git-path", name]);

  const root = yield* git(["rev-parse", "--show-toplevel"]);
  const indexPath = yield* gitPath("index");
  const sourceIndex = yield* fs.readFile(indexPath);
  const base = yield* git(["rev-parse", "--verify", "HEAD"]);

  const cacheHome = path.resolve(
    yield* Config.String("XDG_CACHE_HOME").pipe(
      Config.withDefault(path.join(process.getBuiltinModule("node:os").homedir(), ".cache")),
    ),
  );

  const hookHome = path.join(cacheHome, "reeve", "precommit");

  const gitLocalKeys = new Set((yield* git(["rev-parse", "--local-env-vars"])).split("\n"));

  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !gitLocalKeys.has(key)),
  );

  yield* fs.makeDirectory(hookHome, { recursive: true });

  const slot = yield* Config.String("REEVE_SLOT").pipe(Config.withDefault(""));

  const staged =
    slot === ""
      ? yield* fs.makeTempDirectoryScoped({ directory: hookHome, prefix: "tree-" })
      : path.join(hookHome, `kept-${slot}`);

  yield* fs.makeDirectory(staged, { recursive: true });

  const isolated = { cwd: staged, env };

  const pnpm = (args: readonly string[], outputMode: "forward" | "inherit" = "inherit") =>
    execute("pnpm", args, isolated, outputMode);

  yield* Effect.gen(function* validateStagedTree() {
    const objectFormat = yield* git(["rev-parse", "--show-object-format"]);
    yield* git(["init", "--quiet", "--template=", `--object-format=${objectFormat}`], isolated);
    const gitDir = path.join(staged, ".git");
    const objects = yield* gitPath("objects");
    yield* fs.writeFileString(path.join(gitDir, "objects/info/alternates"), `${objects}\n`);
    yield* fs.writeFileString(path.join(gitDir, "HEAD"), `${base}\n`);
    const shallow = yield* gitPath("shallow");

    if (yield* fs.exists(shallow)) {
      yield* fs.copyFile(shallow, path.join(gitDir, "shallow"));
    }

    const sharedIndex = yield* git(["rev-parse", "--path-format=absolute", "--shared-index-path"]);

    if (sharedIndex !== "") {
      yield* fs.copyFile(
        path.resolve(root, sharedIndex),
        path.join(gitDir, path.basename(sharedIndex)),
      );
    }

    const incoming = path.join(gitDir, "incoming-index");
    yield* fs.writeFile(incoming, sourceIndex);

    const tree = yield* git(["write-tree"], {
      ...isolated,
      env: { ...env, GIT_INDEX_FILE: incoming },
    });

    yield* fs.remove(path.join(gitDir, "index.lock"), { force: true });
    yield* git(["read-tree", "--reset", "-u", tree], isolated);
    yield* git(["clean", "-ffdxq", "--exclude=node_modules"], isolated);

    const manifests = yield* git(
      ["ls-files", "-s", "pnpm-lock.yaml", "pnpm-workspace.yaml", "package.json", "*/package.json"],
      isolated,
    );

    const installed = path.join(gitDir, "installed-manifests");

    const isInstalled =
      (yield* fs.exists(installed)) && (yield* fs.readFileString(installed)) === manifests;

    if (isInstalled) {
      yield* pnpm(["--silent", "--filter", "@reeve/web", "run", "postinstall"]);
    } else {
      yield* fs.remove(installed, { force: true });
      yield* pnpm([
        "install",
        "--frozen-lockfile",
        "--prefer-offline",
        "--config.package-import-method=clone-or-copy",
      ]);
      yield* fs.writeFileString(installed, manifests);
    }

    process.stdout.write(`pre-commit: check of staged tree ${tree}\n`);

    yield* Effect.gen(function* runGate() {
      yield* pnpm(["check:affected"], "forward");

      const currentIndex = yield* fs.readFile(indexPath);

      if (
        currentIndex.length !== sourceIndex.length ||
        !currentIndex.every((byte, index) => byte === sourceIndex[index]) ||
        (yield* git(["rev-parse", "HEAD"])) !== base
      ) {
        return yield* new PrecommitError({
          message: "HEAD or the index changed during validation; retry the commit",
        });
      }

      return yield* Effect.void;
    });
  });
}, Effect.scoped);

const main = Effect.gen(function* main() {
  const signal = yield* listenForInterrupt();
  yield* validate(signal).pipe(
    Effect.catchCause((cause) =>
      Effect.sync(() => {
        const error = Cause.squash(cause);
        process.stderr.write(
          `Pre-commit did not validate the staged tree. ${error instanceof Error ? error.message : String(error)}. Fix: see the output above and rerun \`git commit\`.\n`,
        );
        process.exitCode = 1;
      }),
    ),
  );
  const pending = yield* Deferred.poll(signal);

  if (Option.isSome(pending)) {
    process.exitCode = signalExitCodes[yield* pending.value];
  }
}).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

Effect.runFork(main);
