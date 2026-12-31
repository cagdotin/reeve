// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { currentMonth } from "@reeve/contract/rules";
import type { Page } from "playwright-core";
import {
  expectCount,
  expectEventually,
  expectHidden,
  expectText,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { monthLabel, present } from "../src/steps.ts";

const thisMonth = currentMonth();

const monthName = monthLabel(thisMonth);

const pane = (page: Page) => page.locator('[data-slot="pane-title"]');

const records = (page: Page) =>
  page.getByRole("list", { name: "Transactions" }).getByRole("button");

const foodCell = (page: Page) =>
  page.getByRole("button", { name: /^Food, .*, show transactions$/u }).first();

const seed = async ({ run }: App) => {
  const groups = await run("list_categories", {});
  const category = (name: string) =>
    present(groups.flatMap((group) => group.categories).find((each) => each.name === name));
  const food = category("Food");
  const bills = category("Bills");
  const checking = await run("create_account", {
    name: "Checking",
    balance: 250_000,
    date: `${thisMonth}-01`,
  });
  const card = await run("create_account", { name: "Visa", type: "liability" });
  const day = `${thisMonth}-01`;
  await run("create_transaction", {
    account: checking.id,
    date: day,
    amount: -4200,
    payee: "Grocer",
    category: food.id,
  });
  await run("create_transaction", {
    account: checking.id,
    date: day,
    amount: -10_000,
    payee: "Market",
    splits: [
      { amount: -5500, category: food.id },
      { amount: -4500, category: bills.id },
    ],
  });
  await run("create_transaction", {
    account: card.id,
    date: day,
    amount: -1800,
    payee: "Bakery",
    category: food.id,
  });
  const dashboardPages = await run("list_dashboard_pages", {});
  const pageId = present(dashboardPages[0]).id;
  await run("add_widget", {
    pageId,
    type: "spending-card",
    config: {
      version: 1,
      title: "Food pace",
      presentation: {},
      scope: { accounts: { mode: "inherit" } },
    },
    width: 12,
    height: 3,
  });
  return { pageId, card };
};

test("a Spending figure opens its transactions in the pane, a row its editor, and an edit updates the figure", async ({
  app,
}) => {
  const { page } = app;
  await seed(app);
  await page.goto(`${app.url}/`);
  await page
    .getByRole("region", { name: "Food pace", exact: true })
    .getByRole("link", { name: "Food pace" })
    .click();
  await page.waitForURL(/\/reports\/spending\?widget=/u);
  const reportUrl = page.url();
  await expectText(foodCell(page), "-115.00");
  await foodCell(page).click();
  await expectText(pane(page), `Food · ${monthName}`);
  await expectCount(records(page), 3);
  await expectVisible(page.getByText(/of -\$?100\.00 split/u));
  await expectVisible(page.getByText(/Spent on Food in .*115\.00/u));
  await records(page).filter({ hasText: "Grocer" }).click();
  await expectVisible(page.getByRole("textbox", { name: "Payment" }));
  await page.getByRole("button", { name: "Back to transactions" }).click();
  await expectCount(records(page), 3);
  await records(page).filter({ hasText: "Grocer" }).click();
  const payment = page.getByRole("textbox", { name: "Payment" });
  await payment.fill("50.00");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expectCount(records(page), 3);
  await expectText(foodCell(page), "-123.00");
  await expectVisible(page.getByText(/Spent on Food in .*123\.00/u));
  await expectVisible(page.getByRole("button", { name: "Average", exact: true }));
  await expectEventually(() => page.url(), reportUrl);
  await page.getByRole("link", { name: "Open in register" }).click();
  await page.waitForURL(/\/accounts\/budgeted\?/u);
  await expectEventually(() => new URL(page.url()).searchParams.get("month"), thisMonth);
  await expectVisible(page.getByText("Grocer").first());
  await expectVisible(page.getByText("Market").first());
  await expectVisible(page.getByText("Bakery").first());
  await page.getByRole("button", { name: "Go back" }).click();
  await page.waitForURL(reportUrl);
  await expectHidden(pane(page));
  await expectText(foodCell(page), "-123.00");
});

test("a filtered report offers no register handoff, since the register cannot express its filters", async ({
  app,
}) => {
  const { page, run } = app;
  const { pageId, card } = await seed(app);
  const widget = await run("add_widget", {
    pageId,
    type: "spending-card",
    settings: { conditions: [{ field: "account", op: "is", value: card.id }] },
    width: 12,
    height: 3,
  });
  await page.goto(`${app.url}/reports/spending?widget=${widget.id}`);
  await expectText(foodCell(page), "-18.00");
  await foodCell(page).click();
  await expectCount(records(page), 1);
  await expectVisible(page.getByText("under the report's filters"));
  await expectHidden(page.getByRole("link", { name: "Open in register" }));
});

test("a budget cell's spent figure opens its transactions in the pane, and an edit there updates the cell", async ({
  app,
}) => {
  const { page } = app;
  await seed(app);
  await page.goto(`${app.url}/budget`);
  await expectVisible(page.getByLabel(`Food spent in ${thisMonth}: -115.00`));
  await page.getByLabel(`Food spent in ${thisMonth}`).click();
  await expectText(pane(page), `Food · ${monthName}`);
  await expectCount(records(page), 3);
  await expectVisible(page.getByText(/Spent from Food in .*115\.00/u));
  await expectVisible(page.getByText(/of -\$?100\.00 split/u));
  await records(page).filter({ hasText: "Grocer" }).click();
  await page.getByRole("textbox", { name: "Payment" }).fill("50.00");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expectCount(records(page), 3);
  await expectVisible(page.getByLabel(`Food spent in ${thisMonth}: -123.00`));
  await expectVisible(page.getByText(/Spent from Food in .*123\.00/u));
});

test("a parent category's cell lists its subcategories' transactions too, and a group's total every category's", async ({
  app,
}) => {
  const { page, run } = app;
  await seed(app);
  const groups = await run("list_categories", {});
  const usual = present(
    groups.find((group) => group.categories.some((each) => each.name === "Food")),
  );
  const food = present(usual.categories.find((each) => each.name === "Food"));
  const fruit = await run("create_category", { name: "Fruit", parent: food.id });
  const accounts = await run("list_accounts", {});
  const checking = present(accounts.find((each) => each.name === "Checking"));
  await run("create_transaction", {
    account: checking.id,
    date: `${thisMonth}-01`,
    amount: -700,
    payee: "Orchard",
    category: fruit.id,
  });
  await page.goto(`${app.url}/budget`);
  await page.getByLabel(`Food spent in ${thisMonth}`).click();
  await expectCount(records(page), 4);
  await expectVisible(page.getByText(/Spent from Food and its subcategories in .*122\.00/u));
  await expectVisible(records(page).filter({ hasText: "Orchard" }).getByText(/Fruit/u));
  await page.getByRole("button", { name: "Close panel" }).click();
  await page.getByLabel(`${usual.name} spent in ${thisMonth}`).click();
  await expectText(pane(page), `${usual.name} · ${monthName}`);
  await expectCount(records(page), 4);
  await expectVisible(
    page.getByText(new RegExp(`Spent from the ${usual.name} group in .*167\\.00`, "u")),
  );
  await expectVisible(records(page).filter({ hasText: "Market" }).getByText("-100.00"));
});
