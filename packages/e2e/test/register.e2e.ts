// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { addMonths, currentMonth, today } from "@reeve/contract/rules";
import {
  expectAccountBalance,
  expectCount,
  expectEventually,
  expectHidden,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import { expectNothingCutOff } from "./looks.ts";
import { inOrder, present } from "../src/steps.ts";

test("a transaction added in the register updates the balance and the category's spending", async ({
  app,
}) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const month = today().slice(0, 7);
  await page.goto(`${app.url}/accounts/${checking.id}`);
  await expectAccountBalance(page, "Checking", "1,000.00");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await page.getByRole("combobox", { name: "Payee" }).fill("Corner Grocer");
  await page.keyboard.press("Tab");
  await page.getByRole("combobox", { name: "Category" }).fill("Food");
  await page.getByRole("option", { name: "Food" }).click();
  await page.getByRole("textbox", { name: "Payment" }).fill("12.34");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expectAccountBalance(page, "Checking", "987.66");
  await expectVisible(page.getByRole("button", { name: "Corner Grocer" }));
  await page.getByRole("link", { name: "Budget", exact: true }).click();
  await expectVisible(page.getByLabel(`Food spent in ${month}: -12.34`));
  await expectVisible(page.getByRole("button", { name: "To Budget 1,000.00" }));
});

test("the balances sit right over the rows, and a check narrows the register", async ({ app }) => {
  const { page, run } = app;
  const month = currentMonth();
  const last = addMonths(month, -1);
  const checking = await run("create_account", {
    name: "Checking",
    balance: 100_000,
    date: `${addMonths(month, -3)}-01`,
  });
  const groups = await run("list_categories", {});
  const food = present(present(groups.find((group) => !group.isIncome)).categories[0]);
  await run("create_transaction", {
    account: checking.id,
    date: `${last}-05`,
    amount: -2000,
    payee: "Corner Grocer",
    category: food.id,
    cleared: true,
  });
  await run("create_transaction", {
    account: checking.id,
    date: `${last}-06`,
    amount: -700,
    payee: "Mystery Shop",
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${app.url}/accounts/${checking.id}`);
  const rows = page.getByRole("button", { name: "Corner Grocer", exact: true });
  await expectVisible(rows);
  const balances = page.getByLabel("Balances");
  await expectVisible(balances.getByText("973.00", { exact: true }));
  await expectVisible(balances.getByText("Cleared"));
  await expectVisible(balances.getByText("Uncleared"));
  await inOrder(["Summary", "Balance", "Where the money went", "Coming up"], async (gone) => {
    await expectHidden(page.getByRole("region", { name: gone }));
  });
  const box = async (locator: typeof rows) => present(await locator.boundingBox());
  await expectEventually(async () => {
    const [line, filters, row] = await Promise.all([
      box(balances),
      box(page.getByTestId("register-filters")),
      box(rows),
    ]);
    return Math.abs(line.y + line.height - filters.y) < 2 && row.y < 450;
  }, true);
  const table = page.getByTestId("register-filters");
  await expectVisible(table.getByText("Balance", { exact: true }));
  const check = page.getByRole("button", { name: "1 uncategorized" });
  await check.click();
  await expectVisible(page.getByRole("button", { name: "Mystery Shop", exact: true }));
  await expectHidden(rows);
  await expectHidden(table.getByText("Balance", { exact: true }));
  await page.reload();
  await expectVisible(page.getByRole("button", { name: "Mystery Shop", exact: true }));
  await expectHidden(rows);
  await page.getByRole("button", { name: "1 uncategorized" }).click();
  await expectVisible(rows);
});

test("adding, editing, clearing and bulk actions still work below the balances", async ({
  app,
}) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const date = today();
  await inOrder(["First Shop", "Second Shop"], async (payee) => {
    await run("create_transaction", { account: checking.id, date, amount: -1000, payee });
  });
  await page.goto(`${app.url}/accounts/${checking.id}`);
  await expectVisible(page.getByRole("button", { name: "First Shop", exact: true }));
  const panel = page.getByRole("region", { name: "Panel" });
  await page.keyboard.press("n");
  await expectVisible(panel.getByRole("combobox", { name: "Payee" }));
  await page.keyboard.press("Escape");
  await expectHidden(panel.getByRole("combobox", { name: "Payee" }));
  await page.getByRole("button", { name: "First Shop", exact: true }).click();
  await panel.getByRole("textbox", { name: "Notes" }).fill("For the party");
  await panel.getByRole("button", { name: "Save" }).click();
  await expectVisible(page.getByRole("button", { name: "For the party" }));
  await expectHidden(panel.getByRole("textbox", { name: "Notes" }));
  await expectCount(page.getByRole("button", { name: "Cleared", exact: true }), 1);
  await page.getByRole("button", { name: "Not cleared" }).first().click();
  await expectCount(page.getByRole("button", { name: "Cleared", exact: true }), 2);
  await page.getByRole("checkbox", { name: "Select all" }).click();
  await expectVisible(page.getByText("3 selected"));
  await expectHidden(page.getByRole("button", { name: "Duplicate" }));
  await page.keyboard.press("Escape");
  await expectHidden(page.getByText("3 selected"));
  await expectHidden(page.getByRole("button", { name: "Show the overview" }));
  await expectHidden(page.getByRole("button", { name: "Hide the overview" }));
});

test("the uncategorized view works its queue down to nothing", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const date = today();
  await run("create_transaction", { account: checking.id, date, amount: -1000, payee: "Shop" });
  await run("create_transaction", { account: checking.id, date, amount: -2000, payee: "Shop" });
  await page.goto(`${app.url}/accounts/uncategorized`);
  await expectVisible(page.getByRole("button", { name: "Shop", exact: true }).first());
  await expectHidden(page.getByRole("button", { name: "Add transaction" }));
  await expectHidden(page.getByRole("region", { name: "Most waiting" }));
  await page.getByRole("checkbox", { name: "Select all" }).click();
  await page.getByRole("button", { name: "Categorize", exact: true }).first().click();
  const panel = page.getByRole("region", { name: "Panel" });
  await expectVisible(panel.getByRole("heading", { name: "Categorize 2 transactions" }));
  await panel.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Food" }).click();
  await panel.getByRole("button", { name: "Save" }).click();
  await expectVisible(page.getByText("Nothing to categorize."));
});

test("a phone shows the balances above a list that still adds, with no sideways scroll", async ({
  app,
}) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -1000,
    payee: "Corner Grocer",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/accounts/${checking.id}`);
  await expectVisible(page.getByLabel("Balances").getByText("990.00", { exact: true }));
  await expectVisible(page.getByRole("button", { name: /Corner Grocer/u }));
  await expectHidden(page.getByRole("button", { name: "Where the money went" }));
  await expectNothingCutOff(page);
  await expectEventually(
    () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-slot="scroll-area-viewport"]')].every(
          (each) => each.scrollWidth <= each.clientWidth,
        ),
      ),
    true,
  );
});
