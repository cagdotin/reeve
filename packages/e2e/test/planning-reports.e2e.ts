// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { currentMonth, firstDay } from "@reeve/contract/rules";
import type { Page } from "playwright-core";
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { present } from "../src/steps.ts";

const seed = async ({ run }: App) => {
  const groups = await run("list_categories", {});
  const group = present(groups.find((each) => !each.isIncome));
  const food = await run("create_category", { name: "Groceries", groupId: group.id, before: null });
  const account = await run("create_account", { name: "Checking", balance: 100_000 });

  await run("create_transaction", {
    account: account.id,
    category: food.id,
    payee: "Market",
    amount: -5000,
    date: firstDay(currentMonth()),
  });
};

const named = (page: Page, role: "button" | "combobox" | "option" | "menuitem", name: string) =>
  page.getByRole(role, { name, exact: true });

const pick = async (page: Page, label: string, option: string) => {
  await named(page, "combobox", label).click();
  await named(page, "option", option).click();
};

const commit = async (page: Page, label: string, value: string) => {
  const field = page.getByRole("textbox", { name: label, exact: true });

  await field.fill(value);
  await field.press("Enter");
};

test("a custom report is split, saved, renamed and deleted", async ({ app }) => {
  const { page, run, url } = app;
  await seed(app);
  await page.goto(`${url}/reports/custom`);

  await named(page, "button", "Table").click();
  await expectVisible(page.getByRole("row", { name: /^Groceries.*50\.00/u }));
  await pick(page, "Split", "Payee");
  await expectVisible(page.getByRole("row", { name: /^Market.*50\.00/u }));

  await named(page, "button", "Save").click();
  await named(page, "menuitem", "Save new report…").click();
  await page.getByRole("dialog").getByRole("textbox").fill("By payee");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expectVisible(named(page, "button", "Saved"));

  await pick(page, "Split", "Account");
  await named(page, "button", "Unsaved changes").click();
  await named(page, "menuitem", "Save report").click();

  const splits = async () => {
    const reports = await run("list_custom_reports", {});

    return reports.map(({ groupBy }) => groupBy).join(", ");
  };

  await expectEventually(splits, "Account");

  await named(page, "button", "Saved").click();
  await named(page, "menuitem", "Rename…").click();
  await page.getByRole("dialog").getByRole("textbox").fill("By account");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expectVisible(page.getByRole("heading", { name: "By account", level: 1 }));

  await named(page, "button", "Saved").click();
  await named(page, "menuitem", "Delete report…").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expectEventually(splits, "");
});

test("a formula works out a query of its own", async ({ app }) => {
  const { page, url } = app;
  await seed(app);
  await page.goto(`${url}/reports/formula`);
  await page.getByRole("textbox", { name: "Query name" }).fill("spent");
  await named(page, "button", "Add query").click();
  await expectVisible(page.getByText('QUERY("spent")', { exact: true }));

  const formula = page.getByRole("textbox", { name: "Formula", exact: true });

  await formula.fill("");
  await formula.pressSequentially('=QUERY("spent")*2');
  await expectVisible(page.getByRole("main").getByText("1,900", { exact: true }));
  await named(page, "button", "Delete query spent").click();
  await expectHidden(page.getByText('QUERY("spent")', { exact: true }));
});

test("a Monte Carlo plan takes income and a linked pot, and opens one run", async ({ app }) => {
  const { page, url } = app;
  await seed(app);
  await page.goto(`${url}/reports/monte-carlo`);

  await named(page, "button", "Investment pots").click();
  await pick(page, "Pot 1 linked account", "Checking");
  await expectEventually(
    () => page.getByRole("textbox", { name: "Pot 1 starting balance" }).inputValue(),
    "950.00",
  );

  await named(page, "button", "Income").click();
  await named(page, "button", "Add income").click();
  await commit(page, "Income name", "Pension");
  await commit(page, "Pension yearly amount", "50000");
  await expectVisible(page.getByText(/^In 100% of 5000 simulated scenarios/u));

  await named(page, "button", "Runs").click();
  await named(page, "button", "Open run ranked 1").click();
  await expectVisible(page.getByText(/^Run \d+ of 5000 - survived$/u));
  await expectVisible(page.getByRole("columnheader", { name: "Income" }));
  await named(page, "button", "All runs").click();
  await expectVisible(page.getByText("Showing 1-20 of 5000 runs"));
});
