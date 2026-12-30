import { Config, Effect, FileSystem, Schema } from "effect";
import { chromium } from "playwright-core";

export class NoChromium extends Schema.TaggedError<NoChromium, { readonly brand: unique symbol }>()(
  "NoChromium",
  {
    searched: Schema.Array(Schema.String),
    cause: Schema.Defect(),
  },
) {
  override get message() {
    return `No Chromium found for the e2e tests among ${this.searched.join(", ")}. Fix: set REEVE_E2E_BROWSER to a Chromium-based browser's executable.`;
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

export const browserPath = Effect.fn("E2E.browserPath")(function* findChromium() {
  const fromEnv = yield* Config.String("REEVE_E2E_BROWSER").pipe(Config.withDefault(""));

  if (fromEnv !== "") {
    return fromEnv;
  }

  const fs = yield* FileSystem.FileSystem;
  const home = yield* Config.String("HOME").pipe(Config.withDefault(""));
  const searched = installedBrowsers(home);
  const found = yield* Effect.findFirst(searched, (path) => fs.exists(path));

  return yield* Effect.fromOption(found).pipe(
    Effect.mapError((cause) => new NoChromium({ searched, cause })),
  );
});
