// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";

for (const viewport of ["desktop", "phone"] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`deleting a saved report leaves its widgets on ${viewport} in ${theme}`, async ({
      app,
    }) => {
      const { page, run } = app;
      await page.setViewportSize(
        viewport === "phone" ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      );
      await page.emulateMedia({ colorScheme: theme });
      const saved = await run("create_custom_report", { name: "Shared spending" });
      const dashboard = await run("create_dashboard_page", { name: "My dashboard" });
      const widget = await run("add_widget", {
        pageId: dashboard.id,
        type: "custom-report",
        reportId: saved.id,
        config: {
          version: 1,
          title: "Spending card",
          presentation: {},
          scope: { accounts: { mode: "inherit" } },
        },
      });
      await page.goto(`${app.url}/reports/custom?id=${saved.id}`);
      await page.getByRole("button", { name: "Saved", exact: true }).click();
      await page.getByRole("menuitem", { name: "Delete report…" }).click();
      const dialog = page.getByRole("alertdialog");
      await expectVisible(dialog.getByText(/^Widgets made from it stay/u));
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expectHidden(dialog);
      await page.getByRole("button", { name: "Saved", exact: true }).click();
      await page.getByRole("menuitem", { name: "Delete report…" }).click();
      await dialog.getByRole("button", { name: "Delete", exact: true }).click();
      await page.waitForURL(`${app.url}/reports`);
      await expectEventually(async () => {
        const customReports = await run("list_custom_reports", {});
        return customReports.some((report) => report.id === saved.id);
      }, false);
      await page.goto(`${app.url}/?dashboard=${dashboard.id}`);
      const card = page.getByRole("region", { name: "Spending card", exact: true });
      await card.getByRole("link", { name: "Spending card" }).click();
      await page.waitForURL(`${app.url}/reports/custom?widget=${widget.id}`);
      await expectVisible(page.getByRole("heading", { level: 1, name: "Spending card" }));
      await expectEventually(
        () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true,
      );
    });
  }
}
