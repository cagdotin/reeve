import { Config, Effect, FileSystem, Path, Schema } from "effect";
import { chromium } from "playwright-core";
import { registry } from "playwright-core/lib/coreBundle";

const INSTALL_THE_SHELL = "pnpm browser:install";

export class NoChromium extends Schema.TaggedError<NoChromium, { readonly brand: unique symbol }>()(
  "NoChromium",
  {
    searched: Schema.Array(Schema.String),
    cause: Schema.Defect(),
  },
) {
  override get message() {
    return `No Chromium found for the e2e tests among ${this.searched.join(", ")}. Fix: run \`${INSTALL_THE_SHELL}\`, or set \`REEVE_E2E_BROWSER\` to a Chromium-based browser's executable.`;
  }
}

const installedBrowsers = (home: string) => [
  chromium.executablePath(),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  `${home}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
];

const matchingHeadlessShell = () =>
  registry.registry.findExecutable("chromium-headless-shell").executablePath();

const writePastVitestReporter = (text: string) => Effect.sync(() => process.stderr.write(text));

const sayOncePerRun = Effect.fn("E2E.sayOncePerRun")(function* sayOncePerRun(notice: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const worker = yield* Config.String("VITEST_WORKER_ID").pipe(Config.withDefault(""));
  const temporary = yield* Config.String("TMPDIR").pipe(Config.withDefault("/tmp"));
  const run = worker === "" ? process.pid : process.ppid;
  yield* fs.makeDirectory(path.join(temporary, `reeve-e2e-browser-notice-${run}`)).pipe(
    Effect.andThen(writePastVitestReporter(`${notice}\n`)),
    Effect.catchReason("PlatformError", "AlreadyExists", () => Effect.void),
  );
});

export const browserPath = Effect.fn("E2E.browserPath")(function* findChromium() {
  const fromEnv = yield* Config.String("REEVE_E2E_BROWSER").pipe(Config.withDefault(""));
  if (fromEnv !== "") {
    return fromEnv;
  }
  const fs = yield* FileSystem.FileSystem;
  const shell = matchingHeadlessShell();
  if (shell !== undefined && (yield* fs.exists(shell))) {
    return shell;
  }
  const home = yield* Config.String("HOME").pipe(Config.withDefault(""));
  const installed = installedBrowsers(home);
  const searched = shell === undefined ? installed : [shell, ...installed];
  const found = yield* Effect.findFirst(installed, (path) => fs.exists(path)).pipe(
    Effect.flatMap(Effect.fromOption),
    Effect.catchTag("NoSuchElementError", (cause) => new NoChromium({ searched, cause })),
  );
  yield* sayOncePerRun(
    `Playwright's headless shell is not installed, so the browser tests use ${found}. A full browser costs more CPU. Fix: run \`${INSTALL_THE_SHELL}\`.`,
  );
  return found;
});
