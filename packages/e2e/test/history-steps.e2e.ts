// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import type { Page } from "playwright-core";
import { expectEventually, expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { inOrder } from "../src/steps.ts";

const PHONE = { width: 390, height: 844 };

const asMacApp = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(globalThis, {
      reeve: {
        isDesktop: true,
        platform: "darwin",
        isFullScreen: () => Promise.resolve(false),
        onFullScreenChange: () => () => null,
        onStep: (listener: (step: string) => void) => {
          const stop = new AbortController();
          addEventListener(
            "chose-from-menu",
            (event) => {
              if (event instanceof CustomEvent) {
                listener(String(event.detail));
              }
            },
            { signal: stop.signal },
          );
          return () => {
            stop.abort();
          };
        },
        pickFolder: () => Promise.resolve(null),
        showFolder: () => Promise.resolve(),
      },
    });
  });

const swipe = (page: Page, on: string, x: number) =>
  page
    .locator(on)
    .first()
    .evaluate((element, deltaX) => {
      for (let push = 0; push < 5; push += 1) {
        element.dispatchEvent(new WheelEvent("wheel", { deltaX, bubbles: true }));
      }
    }, x);

const at = (app: App, path: string) =>
  expectEventually(() => {
    const { pathname, search } = new URL(app.page.url());
    return pathname + search;
  }, path);

const openCashFlow = async (app: App) => {
  const { page } = app;
  await page.goto(`${app.url}/reports`);
  await page.getByRole("main").locator('a[href="/reports/cash-flow"]').click();
  await at(app, "/reports/cash-flow");
  await expectVisible(page.getByRole("heading", { level: 1, name: "Cash Flow" }));
};

test("in the Mac app, two fingers and the History menu go back and forward", async ({ app }) => {
  const { page } = app;
  await asMacApp(page);
  await openCashFlow(app);
  await swipe(page, "main", -60);
  await at(app, "/reports");
  await expectVisible(page.getByRole("region", { name: "Where it went" }));
  await page.waitForTimeout(200);
  await swipe(page, "main", 60);
  await at(app, "/reports/cash-flow");
  const choose = (step: string) =>
    page.evaluate((chosen) => {
      dispatchEvent(new CustomEvent("chose-from-menu", { detail: chosen }));
    }, step);
  await choose("back");
  await at(app, "/reports");
  await choose("back");
  await choose("forward");
  await at(app, "/reports/cash-flow");
});

test("in a browser, which swipes by itself, the page adds no second step", async ({ app }) => {
  const { page } = app;
  await openCashFlow(app);
  await swipe(page, "main", -60);
  await page.getByRole("button", { name: "Go back" }).click();
  await at(app, "/reports");
});

test("Back after leaving Settings goes to the page before, not into Settings", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/budget`);
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Home" }).click();
  await at(app, "/");
  await page.keyboard.press("s");
  await at(app, "/settings/general");
  await page.getByRole("link", { name: "Appearance" }).click();
  await at(app, "/settings/appearance");
  await page.getByRole("button", { name: "Back to app" }).click();
  await at(app, "/");
  await page.getByRole("button", { name: "Go back" }).click();
  await at(app, "/budget");
});

test("Settings opened by its address leads into the app, with nothing to go back to", async ({
  app,
}) => {
  const { page } = app;
  await page.goto(`${app.url}/settings/general`);
  await page.getByRole("button", { name: "Back to app" }).click();
  await at(app, "/");
  await expectEventually(() => page.getByRole("button", { name: "Go back" }).isDisabled(), true);
});

test("stepping through months leaves one Back out of Budget", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/rules`);
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("link", { name: "Budget" })
    .click();
  await at(app, "/budget");
  await expectVisible(page.getByRole("button", { name: /^To Budget/u }));
  await inOrder([1, 2, 3], async () => {
    const before = page.url();
    await page.keyboard.press("ArrowRight");
    await expectEventually(() => page.url() !== before, true);
  });
  await page.getByRole("button", { name: "Go back" }).click();
  await at(app, "/rules");
});

test("a narrow window goes back from the bar at its foot", async ({ app }) => {
  const { page } = app;
  await page.setViewportSize(PHONE);
  await page.goto(`${app.url}/reports`);
  const back = page.getByRole("navigation", { name: "Pages" }).getByRole("button", {
    name: "Go back",
  });
  await expectEventually(() => back.isDisabled(), true);
  await page.getByRole("main").locator('a[href="/reports/cash-flow"]').click();
  await at(app, "/reports/cash-flow");
  await back.click();
  await at(app, "/reports");
});
