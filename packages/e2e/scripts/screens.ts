import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { parseArgs } from "node:util";
import { Console, Duration, Effect, FileSystem, Path, Schema } from "effect";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";
import { browserPath } from "../src/browser.ts";

type Theme = "dark" | "light";

const isTheme = (text: string): text is Theme => text === "dark" || text === "light";

const slug = (path: string) =>
  path
    .replace(/^\/$/u, "home")
    .replace(/^\//u, "")
    .replaceAll(/[/?=&]/gu, "_");

interface Shot {
  readonly url: string;
  readonly out: string;
  readonly settle: Duration.Duration;
  readonly full: boolean;
  readonly paths: readonly string[];
}

const shootViewport = Effect.fn("Screens.shootViewport")(function* shootOneViewport(
  browser: Browser,
  shot: Shot,
  theme: Theme,
  width: number,
) {
  const path = yield* Path.Path;

  const context = yield* Effect.acquireRelease(
    Effect.promise(() =>
      browser.newContext({
        viewport: { width, height: width < 768 ? 844 : 900 },
        colorScheme: theme,
        reducedMotion: "reduce",
      }),
    ),
    (opened) => Effect.promise(() => opened.close()),
  );

  const page = yield* Effect.promise(() => context.newPage());
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(`pageerror ${page.url()}: ${error.message}`);
  });

  // oxlint-disable-next-line unicorn/no-array-method-this-argument -- Effect.forEach is not Array#forEach; the callback is an effectful mapper.
  return yield* Effect.forEach(shot.paths, (address) =>
    Effect.gen(function* shootPath() {
      yield* Effect.promise(() => page.goto(`${shot.url}${address}`));
      yield* Effect.promise(() => page.waitForLoadState("networkidle")).pipe(Effect.ignore);
      yield* Effect.sleep(shot.settle);

      const sideways = yield* Effect.promise(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      );

      yield* Effect.promise(() =>
        page.screenshot({
          path: path.join(shot.out, `${slug(address)}.${width}.${theme}.png`),
          fullPage: shot.full,
        }),
      );

      yield* Effect.forEach(pageErrors.splice(0), (pageError) => Effect.logError(pageError), {
        discard: true,
      });

      return sideways ? [`${address} at ${width}`] : [];
    }),
  ).pipe(
    Effect.map((found) => found.flat()),
    Effect.scoped,
  );
});

export class ScreensUsage extends Schema.TaggedError<
  ScreensUsage,
  { readonly brand: unique symbol }
>()("ScreensUsage", {
  argv: Schema.Array(Schema.String),
}) {
  override get message() {
    return `Missing --url or --out in \`${this.argv.join(" ")}\`. Fix: run \`node screens.ts --url <web> --out <dir> [--widths] [--themes] [paths...]\`.`;
  }
}

const readOptions = Effect.fn("Screens.readOptions")(function* readScreensOptions(
  argv: readonly string[],
) {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      url: { type: "string" },
      out: { type: "string" },
      widths: { type: "string", default: "1440,390" },
      themes: { type: "string", default: "dark,light" },
      wait: { type: "string", default: "900" },
      full: { type: "boolean", default: false },
    },
  });

  if (values.url === undefined || values.out === undefined) {
    return yield* new ScreensUsage({ argv });
  }

  return { ...values, url: values.url, out: values.out, paths: positionals };
});

const shootScreens = Effect.fn("Screens.run")(function* shootAllScreens(argv: readonly string[]) {
  const options = yield* readOptions(argv);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(options.out, { recursive: true });
  const executablePath = yield* browserPath();

  const browser = yield* Effect.acquireRelease(
    Effect.promise(() => chromium.launch({ executablePath, headless: true })),
    (launched) => Effect.promise(() => launched.close()),
  );

  const shot: Shot = {
    url: options.url,
    out: options.out,
    settle: Duration.millis(Number(options.wait)),
    full: options.full,
    paths: options.paths.length > 0 ? options.paths : ["/"],
  };

  const widths = options.widths.split(",").map(Number);
  const themes = options.themes.split(",").filter(isTheme);

  // oxlint-disable-next-line unicorn/no-array-method-this-argument -- Effect.forEach is not Array#forEach; the callback is an effectful mapper.
  const overflow = yield* Effect.forEach(
    themes.flatMap((theme) => widths.map((width) => ({ theme, width }))),
    ({ theme, width }) => shootViewport(browser, shot, theme, width),
  );

  const sideways = overflow.flat();

  if (sideways.length > 0) {
    yield* Console.log(`scrolls sideways: ${sideways.join(", ")}`);
  }

  yield* Console.log("done");
}, Effect.scoped);

NodeRuntime.runMain(shootScreens(process.argv.slice(2)).pipe(Effect.provide(NodeServices.layer)));
