// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import type { Page } from "playwright-core";
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";

const offBudget = { mode: "offbudget" } as const;

const seed = async ({ page, run, url }: App) => {
  await run("create_account", { name: "Checking", balance: 100_000 });
  await run("create_account", { name: "Brokerage", balance: 500_000, onBudget: false });
  const dashboard = await run("create_dashboard_page", { name: "Scoped" });
  const widget = await run("add_widget", {
    pageId: dashboard.id,
    type: "net-worth-card",
    width: 6,
    height: 3,
    config: {
      version: 1,
      title: "Investments",
      presentation: {},
      scope: { accounts: { mode: "fixed", value: offBudget } },
    },
  });
  await page.goto(`${url}/?dashboard=${dashboard.id}`);
  return { widget };
};

const card = (page: Page) => page.getByRole("region", { name: "Investments", exact: true });

const scopeParam = (page: Page) => new URL(page.url()).searchParams.get("scope");

for (const viewport of ["desktop", "phone"] as const) {
  test(`a fixed scope shows on its widget and opens its report on ${viewport}`, async ({ app }) => {
    const { page } = app;
    if (viewport === "phone") {
      await page.setViewportSize({ width: 390, height: 844 });
    }
    const { widget } = await seed(app);
    await expectVisible(card(page).getByText("Off-budget accounts · Fixed"));
    await expectVisible(card(page).getByText("5,000.00").first());
    await expectHidden(card(page).getByText("6,000.00"));
    await card(page).getByRole("link", { name: "Investments" }).click();
    await page.waitForURL(`${app.url}/reports/net-worth?widget=${widget.id}`);
    await expectVisible(page.getByText("5,000.00").first());
    await expectHidden(page.getByText("6,000.00"));
  });
}

test("an address with other accounts says so, and returns to the report's own", async ({ app }) => {
  const { page } = app;
  const { widget } = await seed(app);
  const scope = encodeURIComponent(JSON.stringify({ mode: "budgeted" }));
  await page.goto(`${app.url}/reports/net-worth?widget=${widget.id}&scope=${scope}`);
  const alert = page.getByRole("status").filter({ hasText: "Showing budget accounts" });
  await expectVisible(alert);
  await expectVisible(page.getByText("1,000.00").first());
  await alert.getByRole("button", { name: "Use saved accounts" }).click();
  await expectEventually(() => scopeParam(page), null);
  await expectHidden(alert);
  await expectVisible(page.getByText("5,000.00").first());
});
