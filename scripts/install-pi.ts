import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Console, Effect, FileSystem, Path, Schema } from "effect";
import { homedir } from "node:os";
import { runCommand } from "./run-command.ts";

class InstallPiFailed extends Schema.TaggedError<InstallPiFailed>()("InstallPiFailed", {
  step: Schema.String,
  output: Schema.String,
}) {
  override get message(): string {
    return `pi:install: ${this.step} failed:\n${this.output}`;
  }
}

const root = `${import.meta.dirname}/..`;

const run = Effect.fn("InstallPi.run")(function* run(
  cwd: string,
  env: Record<string, string>,
  program: string,
  ...args: readonly string[]
) {
  const { status, stdout, stderr } = yield* runCommand(program, args, {
    cwd,
    env,
    extendEnv: true,
  });
  return status === 0
    ? stdout.trim()
    : yield* new InstallPiFailed({
        step: `${program} ${args.join(" ")}`,
        output: `${stdout}${stderr}`,
      });
});

const installPi = Effect.gen(function* installPi() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cacheHome = yield* Config.String("XDG_CACHE_HOME").pipe(
    Config.withDefault(path.join(homedir(), ".cache")),
  );
  const dataHome = yield* Config.String("XDG_DATA_HOME").pipe(
    Config.withDefault(path.join(homedir(), ".local/share")),
  );
  const target = yield* Config.String("REEVE_PI_INSTALL_DIR").pipe(
    Config.withDefault(path.join(dataHome, "reeve/pi-app")),
  );
  const commit = yield* run(root, {}, "git", "rev-parse", "--verify", "HEAD");
  const clones = path.join(cacheHome, "reeve/pi-install");
  yield* fs.makeDirectory(clones, { recursive: true });
  const clone = yield* fs.makeTempDirectoryScoped({ directory: clones, prefix: "tree-" });
  yield* run(root, {}, "git", "clone", "--quiet", "--shared", "--no-checkout", root, clone);
  yield* run(clone, {}, "git", "checkout", "--quiet", "--detach", commit);
  yield* run(clone, {}, "pnpm", "install", "--frozen-lockfile", "--prefer-offline");

  const next = `${target}.next`;
  const previous = `${target}.previous`;
  yield* run(clone, { REEVE_PI_RELEASE_DIR: next }, "node", "scripts/package-pi.ts");
  yield* fs.remove(previous, { recursive: true, force: true });
  if (yield* fs.exists(target)) {
    yield* fs.rename(target, previous);
  }
  yield* fs.rename(next, target);
  return yield* Console.log(
    `${target}: reeve at ${commit.slice(0, 12)}, without uncommitted changes. On Pi's Plugins page, press Apply, or the first time add this folder.`,
  );
}).pipe(Effect.scoped);

NodeRuntime.runMain(installPi.pipe(Effect.provide(NodeServices.layer)));
