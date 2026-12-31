// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { today as currentDay } from "@reeve/contract/rules";
import type { Locator, Page } from "playwright-core";
import {
  expectCount,
  expectEventually,
  expectHidden,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { expectNothingCutOff } from "./looks.ts";
import { present, inOrder } from "../src/steps.ts";

const TODAY = ["This month", "Categories", "Accounts", "Coming up", "Latest transactions"];

const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const heightOf = (region: Locator) => region.evaluate((element) => element.clientHeight);

const selector = (page: Page) => page.getByRole("button", { name: /^Dashboard: /u });

const actions = (page: Page) => page.getByRole("button", { name: "Dashboard actions" });

const menuItem = (page: Page, name: string | RegExp) => page.getByRole("menuitem", { name });

const dashboards = async ({ run }: App) => await run("list_dashboard_pages", {});

const readingOrder = async (app: App, name: string) => {
  const dashboards2 = await dashboards(app);
  return present(dashboards2.find((each) => each.name === name))
    .widgets.toSorted((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1))
    .map((widget) => widget.type);
};

const regionNames = (page: Page) =>
  page
    .getByRole("main")
    .getByRole("region")
    .evaluateAll((regions) => regions.map((region) => region.getAttribute("aria-label")));

test("a new book opens Today, whole, without any setup", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/`);
  await expectVisible(selector(page).getByText("Today"));
  await inOrder(TODAY, async (name) => {
    await expectVisible(card(page, name));
  });
  await expectEventually(async () => {
    const dashboards2 = await dashboards(app);
    return dashboards2.map((each) => [each.name, each.isDefault]);
  }, [["Today", true]]);
  await actions(page).click();
  await expectVisible(menuItem(page, "Opens by default"));
  await expectEventually(() => menuItem(page, "Delete…").getAttribute("aria-disabled"), "true");
});

test("the widget gallery shows a widget as the dashboard then draws it", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000, date: currentDay() });
  await page.goto(`${app.url}/`);
  await expectVisible(card(page, "Latest transactions"));
  await page.getByRole("button", { name: "Add widget" }).click();
  const gallery = page.getByRole("dialog", { name: "Add a widget" });
  const kind = (name: string) => gallery.getByRole("region", { name, exact: true });
  const entry = (name: string) =>
    gallery
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: `Add ${name}` }) });
  await expectVisible(kind("Your money"));
  await expectVisible(entry("Accounts").getByText("Checking"));
  await inOrder(["Where it went", "Make your own", "Where you stand"], async (name) => {
    await gallery.getByRole("button", { name, exact: true }).click();
    await expectVisible(kind(name));
  });
  await expectHidden(kind("Your money"));
  const drawn = await heightOf(entry("Net Worth").locator("section"));
  await gallery.getByRole("button", { name: "Add Net Worth" }).click();
  await expectHidden(gallery);
  await expectEventually(() => heightOf(card(page, "Net Worth")), drawn);
  await expectEventually(
    () =>
      card(page, "Net Worth").evaluate((element) => {
        const { bottom, top } = element.getBoundingClientRect();
        return top >= 0 && bottom <= window.innerHeight;
      }),
    true,
  );
  await expectEventually(async () => {
    const [first] = await dashboards(app);
    const added = first?.widgets.find(({ type }) => type === "net-worth-card");
    return [added?.width, added?.height];
  }, [6, 3]);
});

test("a second dashboard is made, filled, kept over a reload and opened by default", async ({
  app,
}) => {
  const { page } = app;
  await page.goto(`${app.url}/`);
  await selector(page).click();
  await menuItem(page, "New dashboard…").click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Name" }).fill("Bills");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expectVisible(selector(page).getByText("Bills"));
  await expectVisible(page.getByText("This dashboard is empty"));
  await page.getByRole("button", { name: "Add widget" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Add Coming up" }).click();
  await expectHidden(page.getByRole("dialog"));
  await expectVisible(card(page, "Coming up"));
  await page.reload();
  await expectVisible(selector(page).getByText("Bills"));
  await expectVisible(card(page, "Coming up"));
  await page.goto(`${app.url}/`);
  await expectVisible(selector(page).getByText("Today"));
  await selector(page).click();
  await menuItem(page, /Bills/u).click();
  await page.getByRole("link", { name: "Budget", exact: true }).first().click();
  await page.waitForURL(`${app.url}/budget`);
  await page.getByRole("link", { name: "Home", exact: true }).first().click();
  await expectVisible(selector(page).getByText("Bills"));
  await actions(page).click();
  await menuItem(page, "Open by default").click();
  await expectEventually(async () => {
    const dashboards2 = await dashboards(app);
    return dashboards2.find((each) => each.isDefault)?.name;
  }, "Bills");
  await actions(page).click();
  await menuItem(page, "Move earlier").click();
  await expectEventually(async () => {
    const dashboards3 = await dashboards(app);
    return dashboards3.map((each) => each.name);
  }, ["Bills", "Today"]);
  await page.goto(`${app.url}/`);
  await expectVisible(selector(page).getByText("Bills"));
  await actions(page).click();
  await menuItem(page, "Duplicate…").click();
  await expectEventually(
    () => page.getByRole("dialog").getByRole("textbox", { name: "Name" }).inputValue(),
    "Bills copy",
  );
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expectVisible(selector(page).getByText("Bills copy"));
  await expectVisible(card(page, "Coming up"));
  await actions(page).click();
  await menuItem(page, "Rename…").click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Name" }).fill("Later bills");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expectVisible(selector(page).getByText("Later bills"));
  await expectEventually(async () => {
    const dashboards4 = await dashboards(app);
    return dashboards4.map((each) => each.name);
  }, ["Bills", "Today", "Later bills"]);
});

test("the arrow keys move and resize a widget, each step saved and undone alone", async ({
  app,
}) => {
  const { page } = app;
  const latest = async () => {
    const dashboards2 = await dashboards(app);
    return present(
      present(dashboards2[0]).widgets.find((each) => each.type === "recent-transactions"),
    );
  };
  await page.goto(`${app.url}/`);
  await expectVisible(card(page, "Latest transactions"));
  await page.getByRole("button", { name: "Arrange widgets" }).click();
  const handle = page.getByRole("button", { name: "Arrange Latest transactions" });
  await handle.focus();
  await page.keyboard.press("Shift+ArrowDown");
  await expectEventually(async () => {
    const latest2 = await latest();
    return latest2.height;
  }, 4);
  await page.keyboard.press("ArrowUp");
  await expectEventually(async () => {
    const latest3 = await latest();
    return latest3.y;
  }, 3);
  await expectEventually(
    () => handle.evaluate((element) => element === document.activeElement),
    true,
  );
  await expectVisible(page.getByText("Row 4, column 7, 6 columns wide, 4 rows tall"));
  await page.keyboard.press("ControlOrMeta+z");
  await expectEventually(async () => {
    const { y, height } = await latest();
    return [y, height];
  }, [6, 4]);
  await page.keyboard.press("ControlOrMeta+z");
  await expectEventually(async () => {
    const latest4 = await latest();
    return latest4.height;
  }, 3);
});

test("a phone moves widgets up and down in its one column", async ({ app }) => {
  const { page } = app;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/`);
  await expectVisible(card(page, "This month"));
  await page.getByRole("button", { name: "Arrange widgets" }).click();
  await expectVisible(page.getByRole("button", { name: "Move This month up" }));
  await expectEventually(
    () => page.getByRole("button", { name: "Move This month up" }).isDisabled(),
    true,
  );
  const down = page.getByRole("button", { name: "Move This month down" });
  await down.click();
  await expectEventually(async () => {
    const readingOrder2 = await readingOrder(app, "Today");
    return readingOrder2.slice(0, 2);
  }, ["category-pace", "home-insight"]);
  await expectEventually(async () => {
    const regionNames2 = await regionNames(page);
    return regionNames2.slice(0, 2);
  }, ["Categories", "This month"]);
  await expectEventually(
    () => down.evaluate((element) => element === document.activeElement),
    true,
  );
  await page.keyboard.press("Enter");
  await expectEventually(async () => {
    const readingOrder3 = await readingOrder(app, "Today");
    return readingOrder3.slice(0, 3);
  }, ["category-pace", "account-balances", "home-insight"]);
  await expectNothingCutOff(page);
});

test("deleting the dashboard in view, or following a stale link, lands on the default", async ({
  app,
}) => {
  const { page, run } = app;
  const bills = await run("create_dashboard_page", { name: "Bills" });
  await page.goto(`${app.url}/?dashboard=${bills.id}`);
  await expectVisible(selector(page).getByText("Bills"));
  await actions(page).click();
  await menuItem(page, "Delete…").click();
  await expectVisible(page.getByText("The empty dashboard is deleted"));
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expectVisible(selector(page).getByText("Today"));
  await expectCount(card(page, "Coming up"), 1);
  const old = await run("create_dashboard_page", { name: "Old" });
  await page.goto(`${app.url}/?dashboard=${old.id}`);
  await expectVisible(selector(page).getByText("Old"));
  await run("delete_dashboard_page", { id: old.id });
  await expectVisible(selector(page).getByText("Today"));
  await expectVisible(page.getByRole("status").getByText("That dashboard no longer exists"));
});

test("reset asks first, says what it replaces, and undoes in one step", async ({ app }) => {
  const { page, run } = app;
  const dashboards2 = await dashboards(app);
  const today = present(dashboards2[0]);
  await run("remove_widget", {
    id: present(today.widgets.find((each) => each.type === "account-balances")).id,
  });
  await page.goto(`${app.url}/`);
  await expectVisible(card(page, "This month"));
  await expectHidden(card(page, "Accounts"));
  await actions(page).click();
  await menuItem(page, "Reset to Today’s widgets…").click();
  await expectVisible(page.getByText("Its 5 widgets are replaced"));
  await page.getByRole("button", { name: "Cancel" }).click();
  await expectHidden(card(page, "Accounts"));
  await actions(page).click();
  await menuItem(page, "Reset to Today’s widgets…").click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expectVisible(card(page, "Accounts"));
  await expectEventually(async () => {
    const dashboards3 = await dashboards(app);
    return present(dashboards3[0]).widgets.length;
  }, 6);
  await page.keyboard.press("ControlOrMeta+z");
  await expectHidden(card(page, "Accounts"));
  await expectEventually(
    async () => {
      const dashboards4 = await dashboards(app);
      return present(dashboards4[0])
        .widgets.map((each) => each.id)
        .toSorted();
    },
    today.widgets
      .filter((each) => each.type !== "account-balances")
      .map((each) => each.id)
      .toSorted(),
  );
});

test("another book shows its own dashboards, never the last book's", async ({ app }) => {
  const { page, run } = app;
  const bills = await run("create_dashboard_page", { name: "Bills" });
  const second = await run("create_book", { name: "Second" });
  await page.goto(`${app.url}/?dashboard=${bills.id}`);
  await expectVisible(selector(page).getByText("Bills"));
  await page.evaluate((id) => {
    localStorage.setItem("reeve:book", id);
  }, second.id);
  await page.goto(`${app.url}/?dashboard=${bills.id}`);
  await expectVisible(selector(page).getByText("Today"));
  await selector(page).click();
  await expectVisible(menuItem(page, /Today/u));
  await expectHidden(menuItem(page, /Bills/u));
});
