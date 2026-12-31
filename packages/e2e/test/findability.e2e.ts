// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";
import { DESTINATIONS, REPORTS, SEARCH_SHORTCUTS_INTO_A_PAGE, pagesOf } from "../src/pages.ts";
import type { AppPage } from "../src/pages.ts";
import { inOrder } from "../src/steps.ts";

const pathOf = (url: string) => new URL(url).pathname;

const labelsOf = (pages: readonly AppPage[]) => pages.map(({ label }) => label).toSorted();

const PHONE = { width: 390, height: 844 };

for (const [name, viewport] of [
  ["a computer", { width: 1440, height: 900 }],
  ["a phone", PHONE],
] as const) {
  test(`on ${name}, every page is reachable by clicking from Home`, async ({ app }) => {
    const { page, run } = app;
    await run("create_account", { name: "Checking", balance: 100_000 });
    await page.setViewportSize(viewport);
    await page.goto(`${app.url}/`);
    const rail = page.getByRole("navigation", { name: "Pages" });
    const tabs = page.getByRole("navigation", { name: "Section" });
    const leaveLayer = async () => {
      const back = page.getByRole("button", { name: "Back to app" });
      if ((await back.count()) > 0) {
        await back.click();
      }
    };

    await inOrder(DESTINATIONS, async (destination) => {
      await leaveLayer();
      if (destination.id === "settings" && viewport.width >= 768) {
        await page.getByRole("button", { name: /^Book: /u }).click();
        await page.getByRole("menuitem", { name: /^Settings/u }).click();
      } else if (destination.id === "docs" && viewport.width >= 768) {
        await page
          .getByRole("contentinfo")
          .getByRole("link", { name: destination.label, exact: true })
          .click();
      } else {
        await rail.getByRole("link", { name: destination.label, exact: true }).click();
      }
      await expectEventually(() => pathOf(page.url()), destination.to);
      await inOrder(destination.tabs, async (tab) => {
        await tabs.getByRole("link", { name: tab.label, exact: true }).click();
        await expectEventually(() => pathOf(page.url()), tab.to);
        await expectVisible(page.getByRole("heading", { level: 1 }));
      });
    });
    await leaveLayer();
    await inOrder(REPORTS, async (report) => {
      await rail.getByRole("link", { name: "Home", exact: true }).click();
      await tabs.getByRole("link", { name: "Reports", exact: true }).click();
      await page.getByRole("combobox", { name: /^Report: /u }).click();
      await page.getByRole("option", { name: "All reports" }).click();
      await expectEventually(() => pathOf(page.url()), "/reports");
      await page
        .getByRole("main")
        .getByRole("link", { name: new RegExp(`^${report.label}`, "u") })
        .click();
      await expectEventually(() => pathOf(page.url()), report.to);
    });
  });
}

test("these tests know every page and report the app's search offers", async ({ app }) => {
  const { page, run } = app;
  const saved = await run("list_saved_reports", {});
  await page.goto(`${app.url}/`);
  await page.getByRole("button", { name: "Search and commands" }).click();
  const input = page.getByRole("combobox", { name: "Search", exact: true });
  const offeredIn = (group: string) => async () => {
    const texts = await page
      .getByRole("group", { name: group, exact: true })
      .getByRole("option")
      .allInnerTexts();
    return texts.map((text) => text.trim().replace(/\n.*$/su, "")).toSorted();
  };

  await expectEventually(
    offeredIn("Go to"),
    [
      ...labelsOf(
        DESTINATIONS.filter((destination) => destination.id !== "settings").flatMap(pagesOf),
      ),
      ...SEARCH_SHORTCUTS_INTO_A_PAGE,
    ].toSorted(),
  );
  const browse = page.getByRole("group", { name: "Browse", exact: true });
  await browse.getByRole("option", { name: "Reports", exact: true }).click();
  await expectEventually(
    offeredIn("Reports"),
    [...labelsOf(REPORTS), ...saved.map(({ name }) => name)].toSorted(),
  );
  await input.press("Backspace");
  await browse.getByRole("option", { name: "Settings", exact: true }).click();
  await expectEventually(
    offeredIn("Settings"),
    labelsOf(DESTINATIONS.filter((destination) => destination.id === "settings").flatMap(pagesOf)),
  );
});

test("every page and report is also a search away", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  await page.goto(`${app.url}/`);
  const input = page.getByPlaceholder(/Search pages, accounts/u);
  const targets = [...DESTINATIONS.flatMap(pagesOf), ...REPORTS];
  await expectVisible(page.getByRole("button", { name: "Search and commands" }));
  await inOrder(targets, async (target) => {
    await page.keyboard.press("ControlOrMeta+k");
    await expectVisible(input);
    await input.fill(target.label);
    await page
      .getByRole("option", { name: new RegExp(`^${target.label}`, "u") })
      .first()
      .click();
    await expectEventually(() => pathOf(page.url()), target.to);
    await expectHidden(input);
  });
});

test("the whole page scrolls under the header, wherever the pointer is", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  await page.setViewportSize({ width: 1440, height: 400 });
  await page.goto(`${app.url}/settings/general`);
  const tabs = page.getByRole("navigation", { name: "Section" });
  await expectVisible(tabs);
  const before = await tabs.boundingBox();
  const scrollTop = () =>
    page.evaluate(
      () =>
        document.querySelector('[data-slot="page"]')?.closest('[data-slot="scroll-area-viewport"]')
          ?.scrollTop ?? -1,
    );
  await page.mouse.move(1400, 300);
  await page.mouse.wheel(0, 300);
  await expectEventually(async () => (await scrollTop()) > 0, true);
  await expectEventually(async () => {
    const box = await tabs.boundingBox();
    return box?.y === before?.y;
  }, true);
  await page.getByRole("button", { name: "Back to app" }).click();
  await expectEventually(scrollTop, 0);
});
