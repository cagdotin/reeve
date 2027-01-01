// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { NodeServices } from "@effect/platform-node";
import { createOperations } from "@reeve/contract/operations";
import type { Operations } from "@reeve/contract/operations";
import { startServer } from "@reeve/server";
import { Effect, FileSystem, Schema } from "effect";
import { chromium } from "playwright-core";
import type { Browser, Locator, Page } from "playwright-core";
import { expect, inject, test as base } from "vitest";
import type { TestContext } from "vitest";
import { browserPath } from "./browser.ts";

export interface App {
  readonly url: string;
  readonly run: Operations["run"];
  readonly page: Page;
}

export class UncaughtPageErrors extends Schema.TaggedError<
  UncaughtPageErrors,
  { readonly brand: unique symbol }
>()("UncaughtPageErrors", { errors: Schema.Array(Schema.String) }) {
  override get message() {
    return `Uncaught errors in the page:\n${this.errors.join("\n")}`;
  }
}

const reportFailedPage = Effect.fn("E2E.reportFailedPage")(function* logPageSnapshot(page: Page) {
  const snapshot = yield* Effect.promise(() =>
    page.locator("body").ariaSnapshot({ timeout: 2000 }).catch(String),
  );
  yield* Effect.logError(`The page at ${page.url()} when the test failed:\n${snapshot}`);
});

const serveApp = Effect.fn("E2E.serveApp")(function* serveFreshApp(
  browser: Browser,
  task: TestContext["task"],
  use: (app: App) => Promise<void>,
) {
  const fs = yield* FileSystem.FileSystem;
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-e2e-home-" });
  const server = yield* Effect.acquireRelease(
    Effect.promise(() => startServer({ home, port: 0, webDir: inject("webDir") })),
    (started) => Effect.promise(() => started.close()),
  );

  const context = yield* Effect.acquireRelease(
    Effect.promise(() => browser.newContext({ viewport: { width: 1440, height: 900 } })),
    (opened) => Effect.promise(() => opened.close()),
  );
  context.setDefaultTimeout(10_000);
  const page = yield* Effect.promise(() => context.newPage());
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  yield* Effect.promise(() =>
    use({ url: server.url, run: createOperations(server.url).run, page }),
  );
  if (task.result?.state === "fail") {
    yield* reportFailedPage(page);
  }
  return yield* errors.length === 0 ? Effect.void : new UncaughtPageErrors({ errors });
});

const launchChromium = Effect.fn("E2E.launchChromium")(function* launchHeadless() {
  const executablePath = yield* browserPath();
  return yield* Effect.promise(() => chromium.launch({ executablePath, headless: true }));
});

export const test = base.extend<{ browser: Browser; app: App }>({
  browser: [
    // oxlint-disable-next-line no-empty-pattern -- Vitest reads a fixture's dependencies from this pattern.
    async ({}, use) => {
      const browser = await Effect.runPromise(
        launchChromium().pipe(Effect.provide(NodeServices.layer)),
      );
      await use(browser);
      await browser.close();
    },
    { scope: "file" },
  ],
  app: async ({ browser, task }, use) => {
    await Effect.runPromise(
      serveApp(browser, task, use).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    );
  },
});

const poll = { timeout: 10_000 };

export const expectText = async (locator: Locator, text: string) => {
  await expect
    .poll(async () => {
      const text2 = await locator.innerText();
      return text2.trim();
    }, poll)
    .toBe(text);
};

export const expectVisible = async (locator: Locator) => {
  await expect.poll(() => locator.first().isVisible(), poll).toBe(true);
};

export const expectHidden = async (locator: Locator) => {
  await expect.poll(() => locator.first().isVisible(), poll).toBe(false);
};

export const expectCount = async (locator: Locator, count: number) => {
  await expect.poll(() => locator.count(), poll).toBe(count);
};

export const expectEventually = async <T>(read: () => T | Promise<T>, value: T) => {
  await expect.poll(read, poll).toEqual(value);
};

export const expectValues = async (locator: Locator, values: readonly string[]) => {
  const read = () =>
    locator.evaluateAll((inputs: HTMLInputElement[]) => inputs.map((input) => input.value));
  await expect.poll(read, poll).toEqual(values);
};

const SECONDS_AN_EYE_FOLLOWS = 0.1;

export const expectPillSlidesTo = async (link: Locator) => {
  await link.evaluate((element: HTMLElement, seconds) => {
    const { ownerDocument } = element;
    ownerDocument.addEventListener("transitionrun", ({ propertyName, target }) => {
      if (
        propertyName === "transform" &&
        target instanceof Element &&
        target.matches('nav[aria-label="Section"] .bg-selected')
      ) {
        const { transitionDuration } = getComputedStyle(target);
        const isSeen = Number(transitionDuration.replace("s", "")) >= seconds;
        const { dataset } = ownerDocument.documentElement;
        dataset.pillSlid = isSeen && dataset.pillSlid !== "too short" ? "yes" : "too short";
      }
    });
    element.click();
  }, SECONDS_AN_EYE_FOLLOWS);
  await expectEventually(() => link.page().locator("html").getAttribute("data-pill-slid"), "yes");
};

export const expectAccountBalance = async (page: Page, name: string, balance: string) => {
  await expectVisible(page.getByRole("button", { name: `Accounts shown: ${name}` }));
  const shown = async () => {
    const text = await page
      .getByRole("main")
      .innerText()
      .catch(() => "");
    return /\bBalance\s+(?<balance>-?[\d,.]+)/u.exec(text)?.groups?.balance;
  };
  await expect.poll(shown, poll).toBe(balance);
};

export const openAccount = async (page: Page, name: string, balance: string) => {
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("link", { name: "Accounts", exact: true })
    .click();
  await page.getByRole("button", { name: /^Accounts shown: /u }).click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${name} ${balance}`, "u") }).click();
};
