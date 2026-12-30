// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { NodeServices } from "@effect/platform-node";
import { Config, Effect, FileSystem, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    webDir: string;
  }
}

export class WebBuildFailed extends Schema.TaggedError<
  WebBuildFailed,
  { readonly brand: unique symbol }
>()("WebBuildFailed", {
  exitCode: Schema.Int,
}) {
  override get message() {
    return `Building the web app for the e2e tests exited ${this.exitCode}. Fix: run \`pnpm --filter @reeve/web exec vite build\` and read its errors.`;
  }
}

const buildWeb = Effect.fn("E2E.buildWeb")(function* buildWebIntoTemporaryFolder() {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const webDir = yield* fs.makeTempDirectory({ prefix: "reeve-e2e-web-" });

  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(
      "pnpm",
      [
        "--filter",
        "@reeve/web",
        "exec",
        "vite",
        "build",
        "--outDir",
        webDir,
        "--emptyOutDir",
        "--logLevel",
        "error",
      ],
      { stdin: "ignore", stdout: "ignore", stderr: "inherit" },
    ),
  );

  if (exitCode !== 0) {
    return yield* new WebBuildFailed({ exitCode });
  }

  return webDir;
});

const removeWebDir = Effect.fn("E2E.removeWebDir")(function* removeBuiltWeb(webDir: string) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.remove(webDir, { recursive: true });
});

const keepWebDir = Effect.void;

export default async function setup(project: TestProject) {
  const given = await Effect.runPromise(
    Config.String("REEVE_E2E_WEB_DIR").pipe(Config.withDefault("")),
  );

  const webDir =
    given === ""
      ? await Effect.runPromise(buildWeb().pipe(Effect.provide(NodeServices.layer)))
      : given;

  project.provide("webDir", webDir);

  const teardown = given === "" ? removeWebDir(webDir) : keepWebDir;

  return () => Effect.runPromise(teardown.pipe(Effect.provide(NodeServices.layer)));
}
