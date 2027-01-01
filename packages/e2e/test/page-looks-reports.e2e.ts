// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { test } from "../src/fixtures.ts";
import { REPORTS } from "../src/pages.ts";
import {
  expectPagesLookRight,
  PAGE_LOOKS,
  seedBook,
  seedPurchases,
  VIEWPORTS,
  withData,
} from "./page-checks.ts";

for (const [name, viewport] of VIEWPORTS) {
  test(`on ${name}, of the reports ${PAGE_LOOKS}`, async ({ app }) => {
    await seedBook(app.run);
    await seedPurchases(app.run);
    const dashboard = await app.run("create_dashboard_page", { name: "Mine" });
    const widget = await app.run("add_widget", { pageId: dashboard.id, type: "net-worth-card" });
    const report = await app.run("create_custom_report", { name: "Shared spending" });
    const custom = await app.run("add_widget", {
      pageId: dashboard.id,
      type: "custom-report",
      reportId: report.id,
      config: {
        version: 1,
        title: "Spending card",
        presentation: {},
        scope: { accounts: { mode: "inherit" } },
      },
    });
    await expectPagesLookRight(app, viewport, [
      ...withData(REPORTS),
      { to: `/reports/net-worth?widget=${widget.id}`, shows: "945.00" },
      { to: `/reports/custom?widget=${custom.id}`, shows: "Groceries" },
    ]);
  });
}
