// @effect-diagnostics asyncFunction:off -- Vitest fixtures drive Playwright, whose browser API is Promise-only.
import { NodeServices } from "@effect/platform-node";
import type { Operations } from "@reeve/contract/operations";
import { Effect, FileSystem, Layer, Schema } from "effect";
import { HttpServer } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { Page } from "playwright-core";
import { test as base } from "./fixtures.ts";
import { piHost } from "./pi-host.ts";

interface View {
  readonly book: { readonly id: string; readonly name: string } | null;
  readonly href: string;
  readonly page: string;
  readonly title: string;
  readonly account: { readonly id: string; readonly name: string } | null;
  readonly selected: readonly string[];
  readonly pane: { readonly kind: string; readonly id: string | null } | null;
  readonly search: string | null;
  readonly unsaved: boolean;
}

interface HostTheme {
  readonly dark: { readonly background: string };
  readonly fonts: { readonly sans: string };
  readonly style: { readonly frame: "flat"; readonly shell: "quiet" };
}

interface HostPage {
  readonly element: HTMLElement;
  readonly goTo: (href: string) => void;
  readonly views: readonly View[];
  readonly asks: readonly (string | null)[];
  readonly steps: readonly number[];
  readonly violations: readonly string[];
  readonly reeve: {
    readonly select: (ids: readonly string[]) => void;
    readonly setTheme: (theme: HostTheme, scheme: "light" | "dark") => void;
    readonly close: () => Promise<void>;
  };
}

declare global {
  // oxlint-disable-next-line no-var -- A global of the page under test has to be a var to be declared.
  var pi: HostPage;
}

export interface Pi {
  readonly page: Page;
  readonly run: Operations["run"];
  readonly mount: (path?: string) => Promise<void>;
  readonly goTo: (href: string) => Promise<void>;
  readonly address: () => string;
  readonly view: () => Promise<View | undefined>;
}

class PiBuildFailed extends Schema.TaggedError<PiBuildFailed, { readonly brand: unique symbol }>()(
  "PiBuildFailed",
  { exitCode: Schema.Int },
) {
  override get message() {
    return `Building reeve for a host exited ${this.exitCode}. Fix: run \`pnpm --filter @reeve/web build:pi\` and read its errors.`;
  }
}

const build = Effect.gen(function* buildForHost() {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const webDir = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-e2e-pi-" });
  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(
      "pnpm",
      ["--filter", "@reeve/web", "build:pi", "--outDir", webDir, "--logLevel", "error"],
      { stdin: "ignore", stdout: "ignore", stderr: "inherit" },
    ),
  );
  return exitCode === 0 ? webDir : yield* new PiBuildFailed({ exitCode });
});

export const test = base.extend<{ piBuild: string; pi: Pi }>({
  piBuild: [
    // oxlint-disable-next-line no-empty-pattern -- Vitest reads a fixture's dependencies from this pattern.
    async ({}, use) => {
      await Effect.runPromise(
        build.pipe(
          Effect.flatMap((webDir) => Effect.promise(() => use(webDir))),
          Effect.scoped,
          Effect.provide(NodeServices.layer),
        ),
      );
    },
    { scope: "file" },
  ],
  pi: async ({ app, piBuild }, use) => {
    const { page, run, url } = app;
    const host = Effect.gen(function* servedHost() {
      const { address } = yield* HttpServer.HttpServer;
      const origin = HttpServer.formatAddress(address);
      yield* Effect.promise(() =>
        use({
          page,
          run,
          mount: async (path = "/") => {
            await page.goto(`${origin}/reeve?at=${encodeURIComponent(path)}`);
          },
          goTo: (href) =>
            page.evaluate((to) => {
              globalThis.pi.goTo(to);
            }, href),
          address: () => new URL(page.url()).searchParams.get("at") ?? "/",
          view: () => page.evaluate(() => globalThis.pi.views.at(-1)),
        }),
      );
    });
    await Effect.runPromise(
      host.pipe(Effect.provide(piHost(url, piBuild).pipe(Layer.orDie)), Effect.scoped),
    );
  },
});
