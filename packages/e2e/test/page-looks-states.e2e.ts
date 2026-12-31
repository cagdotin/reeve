// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { WidgetType } from "@reeve/contract/catalog";
import { expectCount, expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { inOrder } from "../src/steps.ts";
import { expectWordsReadIn } from "./looks.ts";
import {
  expectPagesLookRight,
  PAGE_LOOKS,
  seedAccount,
  seedBook,
  VIEWPORTS,
} from "./page-checks.ts";

const PLACEMENT = { version: 1, title: null, presentation: {} } as const;

const seedEveryWidget = async (run: App["run"]) => {
  await seedBook(run);
  const { id: pageId } = await run("create_dashboard_page", { name: "Everything" });
  const { id: reportId } = await run("create_custom_report", { name: "Shared spending" });
  await inOrder(WidgetType.literals, async (type) => {
    if (type === "markdown-card") {
      const settings = { content: "Saving for a boat" };
      await run("add_widget", { pageId, type, config: { ...PLACEMENT, settings } });
    } else if (type === "formula-card") {
      await run("add_widget", { pageId, type, settings: { formula: "=1+1" } });
    } else if (type === "custom-report") {
      await run("add_widget", { pageId, type, reportId });
    } else if (type.endsWith("-card")) {
      await run("add_widget", { pageId, type });
    } else {
      const scope = { accounts: { mode: "inherit" } } as const;
      await run("add_widget", { pageId, type, config: { ...PLACEMENT, scope, settings: {} } });
    }
  });
  return `/?dashboard=${pageId}`;
};

const WITH_ONLY_AN_ACCOUNT = [
  { to: "/rules", shows: "No rules yet." },
  { to: "/schedules", shows: "Schedules track bills" },
  { to: "/payees", shows: "Starting Balance" },
];

for (const [name, viewport] of VIEWPORTS) {
  test(`on ${name}, with only an account ${PAGE_LOOKS}`, async ({ app }) => {
    await seedAccount(app.run);
    await expectPagesLookRight(app, viewport, WITH_ONLY_AN_ACCOUNT);
  });
}

for (const [name, viewport] of VIEWPORTS) {
  test(`on ${name}, every kind of widget in the gallery reads in either theme`, async ({ app }) => {
    const { page, run, url } = app;
    await seedBook(run);
    await page.setViewportSize(viewport);
    await page.goto(`${url}/`);
    await page.getByRole("button", { name: "Add widget" }).click();
    const gallery = page.getByRole("dialog", { name: "Add a widget" });
    await inOrder(
      ["Your money", "Where you stand", "Where it went", "Make your own"],
      async (kind) => {
        await gallery.getByRole("button", { name: kind, exact: true }).click();
        await expectVisible(gallery.getByRole("region", { name: kind, exact: true }));
        await expectWordsReadIn(page, "light");
        await expectWordsReadIn(page, "dark");
      },
    );
  });
}

for (const [name, viewport] of VIEWPORTS) {
  test(`on ${name}, with every kind of widget ${PAGE_LOOKS}`, async ({ app }) => {
    const to = await seedEveryWidget(app.run);
    await expectPagesLookRight(app, viewport, [
      { to, shows: "Saving for a boat" },
      { to, shows: "Corner Grocer" },
    ]);
    await expectCount(app.page.getByRole("main").getByRole("region"), WidgetType.literals.length);
  });
}
