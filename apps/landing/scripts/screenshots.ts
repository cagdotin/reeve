import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { createOperations } from "@reeve/contract/operations";
import { startServer } from "@reeve/server";
import { Console, Effect, FileSystem, Path, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { chromium } from "playwright-core";
import { browserPath } from "../../../packages/e2e/src/browser.ts";
import { seed } from "../../../packages/e2e/scripts/seed.ts";

const SHOTS = {
  home: "/",
  budget: "/budget",
  transactions: "/accounts/all",
  sankey: "/reports/sankey",
  "net-worth": "/reports/net-worth",
} as const;

const SETTLE_MS = 800;

class ScreenshotStepFailed extends Schema.TaggedError<
  ScreenshotStepFailed,
  { readonly brand: unique symbol }
>()("ScreenshotStepFailed", {
  step: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `The landing screenshots stopped at "${this.step}". Fix: read the cause, then rerun \`pnpm --filter @reeve/landing screenshots\`.`;
  }
}

const attempt = <A>(step: string, task: () => Promise<A>) =>
  Effect.tryPromise({ try: task, catch: (cause) => new ScreenshotStepFailed({ step, cause }) });

const buildWeb = Effect.fn("LandingScreenshots.buildWeb")(function* buildWeb(outDir: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const exitCode = yield* Effect.scoped(
    Effect.gen(function* spawnBuild() {
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          "pnpm",
          ["--filter", "@reeve/web", "exec", "vite", "build", "--outDir", outDir, "--emptyOutDir"],
          { stdin: "ignore", stdout: "ignore", stderr: "inherit" },
        ),
      );

      return yield* handle.exitCode;
    }),
  );

  if (exitCode !== 0) {
    return yield* new ScreenshotStepFailed({ step: "build @reeve/web", cause: exitCode });
  }

  return exitCode;
});

const screenshots = Effect.gen(function* screenshots() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const out = path.join(import.meta.dirname, "../public/screens");
  const webDir = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-landing-web-" });
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-landing-home-" });

  yield* buildWeb(webDir);

  const server = yield* Effect.acquireRelease(
    attempt("start the server", () => startServer({ home, port: 0, webDir })),
    (running) => Effect.promise(() => running.close()),
  );

  const executablePath = yield* browserPath();

  const browser = yield* Effect.acquireRelease(
    attempt("launch Chromium", () => chromium.launch({ executablePath, headless: true })),
    (launched) => Effect.promise(() => launched.close()),
  );

  yield* attempt("seed the book", () => seed(createOperations(server.url).run));
  yield* fs.makeDirectory(out, { recursive: true });

  for (const theme of ["light", "dark"] as const) {
    const context = yield* Effect.acquireRelease(
      attempt(`open a ${theme} context`, () =>
        browser.newContext({
          viewport: { width: 1440, height: 900 },
          deviceScaleFactor: 2,
          colorScheme: theme,
          reducedMotion: "reduce",
        }),
      ),
      (opened) => Effect.promise(() => opened.close()),
    );

    const page = yield* attempt("open a page", () => context.newPage());

    for (const [name, route] of Object.entries(SHOTS)) {
      const file = `${name}-${theme}.png`;

      yield* attempt(`open ${route}`, () => page.goto(`${server.url}${route}`));
      yield* attempt(`let ${route} go idle`, () => page.waitForLoadState("networkidle"));
      yield* attempt(`let ${route} settle`, () => page.waitForTimeout(SETTLE_MS));
      yield* attempt(`capture ${file}`, () => page.screenshot({ path: path.join(out, file) }));
      yield* Console.log(file);
    }
  }
});

NodeRuntime.runMain(screenshots.pipe(Effect.scoped, Effect.provide(NodeServices.layer)));
