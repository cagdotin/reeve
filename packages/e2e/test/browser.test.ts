import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, FileSystem, Path } from "effect";
import { browserPath } from "../src/browser.ts";

const BRAVE = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";

const chosenWhere = (isInstalled: (path: string) => boolean, env: Record<string, string> = {}) =>
  browserPath().pipe(
    Effect.provide([
      FileSystem.layerNoop({
        exists: (path) => Effect.succeed(isInstalled(path)),
        makeDirectory: () => Effect.void,
      }),
      Path.layer,
      ConfigProvider.layer(ConfigProvider.fromUnknown(env)),
    ]),
  );

describe("the browser the end-to-end tests run in", () => {
  it.effect("is Playwright's headless shell before any full browser", () =>
    Effect.gen(function* prefersTheShell() {
      expect(yield* chosenWhere(() => true)).toMatch(/chrome-headless-shell$/u);
    }),
  );

  it.effect("is an installed browser where the shell is missing", () =>
    Effect.gen(function* fallsBack() {
      expect(yield* chosenWhere((path) => path === BRAVE)).toBe(BRAVE);
    }),
  );

  it.effect("is the one REEVE_E2E_BROWSER names before all others", () =>
    Effect.gen(function* obeysTheVariable() {
      const env = { REEVE_E2E_BROWSER: "/opt/mine" };
      expect(yield* chosenWhere(() => true, env)).toBe("/opt/mine");
    }),
  );

  it.effect("names the command that installs the shell when there is none", () =>
    Effect.gen(function* saysHowToFixIt() {
      const error = yield* Effect.flip(chosenWhere(() => false));
      expect(error.message).toContain("pnpm browser:install");
    }),
  );
});
