// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import type { Page } from "playwright-core";
import { expectCount, expectEventually, expectText, expectVisible, test } from "../src/fixtures.ts";
import { present } from "../src/steps.ts";

const PHONE = { width: 390, height: 844 };

const tabs = (page: Page) => page.getByRole("navigation", { name: "Section" });

const currentTab = (page: Page) => tabs(page).locator('[aria-current="page"]');

const dashboardSelector = (page: Page) => page.getByRole("button", { name: /^Dashboard: /u });

const allReports = (page: Page) => page.getByRole("link", { name: "All reports" });

const openReport = async (page: Page, path: string) => {
  await page.getByRole("main").locator(`a[href="${path}"]`).click();
};

test("Home opens Today under the Dashboards and Reports tabs, with no Reports destination", async ({
  app,
}) => {
  const { page } = app;
  await page.goto(`${app.url}/`);
  await expectVisible(dashboardSelector(page).getByText("Today"));
  await expectEventually(
    () => tabs(page).getByRole("link").allTextContents(),
    ["Dashboards", "Reports"],
  );
  await expectText(currentTab(page), "Dashboards");
  const rail = page.getByRole("navigation", { name: "Pages" });
  await expectCount(rail.getByRole("link", { name: "Reports", exact: true }), 0);
  await expectEventually(
    () => rail.getByRole("link", { name: "Home", exact: true }).getAttribute("aria-current"),
    "page",
  );
});

test("Home returns to the dashboard last shown and Reports to the whole list, a reload starts over", async ({
  app,
}) => {
  const { page, run } = app;
  const bills = await run("create_dashboard_page", { name: "Bills" });
  await page.goto(`${app.url}/`);
  await dashboardSelector(page).click();
  await page.getByRole("menuitem", { name: /Bills/u }).click();
  await page.waitForURL(`${app.url}/?dashboard=${bills.id}`);
  await tabs(page).getByRole("link", { name: "Reports" }).click();
  await page.waitForURL(`${app.url}/reports`);
  await expectText(currentTab(page), "Reports");
  await openReport(page, "/reports/spending");
  await page.waitForURL(`${app.url}/reports/spending`);
  await expectText(currentTab(page), "Reports");
  const rail = page.getByRole("navigation", { name: "Pages" });
  await rail.getByRole("link", { name: "Home", exact: true }).click();
  await page.waitForURL(`${app.url}/?dashboard=${bills.id}`);
  await expectVisible(dashboardSelector(page).getByText("Bills"));
  await tabs(page).getByRole("link", { name: "Reports" }).click();
  await page.waitForURL(`${app.url}/reports`);
  await openReport(page, "/reports/spending");
  await page.waitForURL(`${app.url}/reports/spending`);
  await tabs(page).getByRole("link", { name: "Reports" }).click();
  await page.waitForURL(`${app.url}/reports`);
  await rail.getByRole("link", { name: "Budget", exact: true }).click();
  await page.waitForURL(`${app.url}/budget`);
  await page.keyboard.press("r");
  await page.waitForURL(`${app.url}/reports`);
  await page.keyboard.press("h");
  await page.waitForURL(`${app.url}/?dashboard=${bills.id}`);
  await page.goto(`${app.url}/reports/net-worth`);
  await tabs(page).getByRole("link", { name: "Dashboards" }).click();
  await page.waitForURL(`${app.url}/`);
  await expectVisible(dashboardSelector(page).getByText("Today"));
});

test("a direct link to a report opens it with Reports current and nothing to go back to", async ({
  app,
}) => {
  const { page } = app;
  await page.goto(`${app.url}/reports/cash-flow`);
  await expectVisible(allReports(page));
  await expectText(currentTab(page), "Reports");
  await expectText(page.getByRole("heading", { level: 1 }), "Cash Flow");
  await expectEventually(() => page.getByRole("button", { name: "Go back" }).isDisabled(), true);
  await expectCount(page.getByRole("button", { name: "Back", exact: true }), 0);
  await tabs(page).getByRole("link", { name: "Dashboards" }).click();
  await expectVisible(dashboardSelector(page).getByText("Today"));
  await page.getByRole("button", { name: "Go back" }).click();
  await page.waitForURL(`${app.url}/reports/cash-flow`);
  await page.reload();
  await expectText(currentTab(page), "Reports");
  await expectVisible(allReports(page));
});

test("old addresses land on All reports and on the dashboard they named", async ({ app }) => {
  const { page, run } = app;
  const bills = await run("create_dashboard_page", { name: "Bills" });
  await page.goto(`${app.url}/reports/library`);
  await page.waitForURL(`${app.url}/reports`);
  await expectText(page.getByRole("heading", { level: 1 }), "All reports");
  await page.goto(`${app.url}/reports?page=${bills.id}`);
  await page.waitForURL(`${app.url}/?dashboard=${bills.id}`);
  await expectVisible(dashboardSelector(page).getByText("Bills"));
});

test("All reports opens with the saved reports, and one names itself beside the way back until deleted", async ({
  app,
}) => {
  const { page, run } = app;
  const report = await run("create_saved_report", {
    name: "Family net worth",
    definition: {
      version: 1,
      type: "net-worth",
      settings: {},
      scope: { accounts: { mode: "all" } },
    },
  });
  await page.goto(`${app.url}/reports`);
  await expectText(
    page.getByRole("main").getByRole("heading", { level: 2 }).first(),
    "Saved reports",
  );
  await expectCount(allReports(page), 0);
  const saved = page.getByRole("region", { name: "Saved reports" });
  await saved.getByRole("link", { name: /^Family net worth/u }).click();
  await page.waitForURL(`${app.url}/reports/net-worth?report=${report.id}`);
  await expectText(page.locator('[data-slot="report-name"]'), "Family net worth");
  await allReports(page).click();
  await page.waitForURL(`${app.url}/reports`);
  await saved.getByRole("link", { name: /^Family net worth/u }).click();
  await page.getByRole("button", { name: "More ways to save" }).click();
  await page.getByRole("menuitem", { name: "Delete report…" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await page.waitForURL(`${app.url}/reports`);
  await expectCount(saved, 0);
});

test("opening a widget's report makes Reports the current tab, and Back returns to the dashboard", async ({
  app,
}) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 250_000 });
  const dashboardPages = await run("list_dashboard_pages", {});
  const pageId = present(dashboardPages[0]).id;
  const widget = await run("add_widget", { pageId, type: "net-worth-card", width: 6, height: 3 });
  await page.goto(`${app.url}/`);
  await page
    .getByRole("region", { name: "Net Worth", exact: true })
    .getByRole("link", { name: "Net Worth", exact: true })
    .click();
  await page.waitForURL(`${app.url}/reports/net-worth?widget=${widget.id}`);
  await expectText(currentTab(page), "Reports");
  await page.getByRole("button", { name: "Go back" }).click();
  await page.waitForURL(`${app.url}/`);
  await expectText(currentTab(page), "Dashboards");
});

test("on a phone, a report keeps Home's tabs and its way back, and the shortcuts list Reports", async ({
  app,
}) => {
  const { page } = app;
  await page.setViewportSize(PHONE);
  await page.goto(`${app.url}/reports/spending`);
  await expectText(currentTab(page), "Reports");
  await expectVisible(allReports(page));
  await expectEventually(
    () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Shortcuts" }).click();
  const sheet = page.getByRole("dialog", { name: "Shortcuts" });
  const keys = sheet.getByRole("listitem");
  await expectText(keys.filter({ hasText: /^Reports/u }), "Reports\nR");
  await expectText(keys.filter({ hasText: /^Home/u }), "Home\nH");
});

test("leaving a report for Dashboards slides the pill, since the tabs stay mounted", async ({
  app,
}) => {
  const { page } = app;
  await page.goto(`${app.url}/reports/cash-flow`);
  await expectVisible(tabs(page).locator(".bg-primary").last());
  const positions = await page.evaluate(() => {
    const { promise, resolve } = Promise.withResolvers<readonly number[]>();
    const seen = new Set<number>();
    const started = performance.now();
    const tick = () => {
      const pill = [...document.querySelectorAll('nav[aria-label="Section"] .bg-primary')].pop();
      if (pill !== undefined) {
        seen.add(Math.round(new DOMMatrix(getComputedStyle(pill).transform).m41));
      }
      if (performance.now() - started < 1500) {
        requestAnimationFrame(tick);
      } else {
        resolve([...seen]);
      }
    };
    tick();
    document.querySelector<HTMLElement>('nav[aria-label="Section"] a')?.click();
    return promise;
  });
  await expectEventually(() => positions.length > 5, true);
  await expectText(currentTab(page), "Dashboards");
});
