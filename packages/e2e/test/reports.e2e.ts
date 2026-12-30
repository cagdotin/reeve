// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { addMonths, currentMonth, firstDay } from "@reeve/contract/rules";
import type { Page } from "playwright-core";
import {
  expectCount,
  expectEventually,
  expectHidden,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { inOrder, present } from "../src/steps.ts";

const month = currentMonth();

const seed = async ({ run }: App) => {
  const groups = await run("list_categories", {});
  const group = present(groups.find((each) => !each.isIncome));
  const food = await run("create_category", { name: "Groceries", groupId: group.id, before: null });
  const rent = await run("create_category", { name: "Lease", groupId: group.id, before: null });

  const checking = await run("create_account", {
    name: "Checking",
    balance: 100_000,
    date: firstDay(addMonths(month, -2)),
  });

  const card = await run("create_account", { name: "Card", balance: 0 });

  const spent = [
    { account: checking.id, category: rent.id, payee: "Landlord", amount: -40_000 },
    { account: checking.id, category: food.id, payee: "Market", amount: -5000 },
    { account: card.id, category: food.id, payee: "Bakery", amount: -1500 },
  ];

  const dated = [month, addMonths(month, -1)].flatMap((each) =>
    spent.map((transaction) => ({ ...transaction, date: firstDay(each) })),
  );

  await inOrder(dated, async (transaction) => {
    await run("create_transaction", transaction);
  });
};

const named = (page: Page, role: "button" | "combobox" | "option" | "menuitem", name: string) =>
  page.getByRole(role, { name, exact: true });

const pick = async (page: Page, label: string, option: string) => {
  await named(page, "combobox", label).click();
  await named(page, "option", option).click();
};

const open = async ({ page, url }: App, address: string) => {
  await page.goto(`${url}/reports/${address}`);
};

test("each report shows its headline figures", async ({ app }) => {
  const { page } = app;
  await seed(app);

  const headlines = [
    ["net-worth", "70.00"],
    ["cash-flow", "-930.00"],
    ["spending", "465.00"],
    ["sankey", "Groceries"],
    ["calendar", "465.00"],
    ["summary", "70.00"],
    ["balance-forecast", "70.00"],
    ["budget-analysis", "465.00"],
    ["age-of-money", "days"],
  ] as const;

  await inOrder(headlines, async ([address, figure]) => {
    await open(app, address);
    await expectVisible(page.getByRole("main").getByText(figure));
  });
});

test("filters narrow a report together or apart, and come off again", async ({ app }) => {
  const { page } = app;
  await seed(app);
  await open(app, "cash-flow");
  const expenses = (amount: string) => page.getByText(amount, { exact: true });
  await expectVisible(expenses("-930.00"));

  await named(page, "button", "Filter").click();
  await pick(page, "Value", "Groceries");
  await named(page, "button", "Apply").click();
  await expectVisible(expenses("-130.00"));

  await named(page, "button", "Filter").click();
  await pick(page, "Field", "Account");
  await pick(page, "Value", "Checking");
  await named(page, "button", "Apply").click();
  await expectVisible(expenses("-100.00"));

  await page.getByRole("combobox", { name: "Match" }).click();
  await named(page, "option", "Any of").click();
  await expectVisible(expenses("-930.00"));

  await named(page, "button", "Remove filter").last().click();
  await expectVisible(expenses("-130.00"));
});

test("a report is saved under a name, renamed, changed and reverted", async ({ app }) => {
  const { page, run } = app;
  await seed(app);
  await open(app, "cash-flow");
  await named(page, "button", "Hide balance").click();
  await named(page, "button", "Save as new report").click();
  const name = page.getByRole("dialog").getByRole("textbox");
  await name.fill("My flow");
  await name.press("Enter");
  await expectVisible(page.getByRole("combobox", { name: "Report: My flow" }));

  await named(page, "button", "Rename").click();
  await name.fill("Our flow");
  await name.press("Enter");
  await expectVisible(page.getByRole("combobox", { name: "Report: Our flow" }));
  await named(page, "button", "Save report").click();

  await expectEventually(async () => {
    const reports = await run("list_saved_reports", {});

    return reports.some((report) => report.name === "Our flow");
  }, true);

  await named(page, "button", "Show balance").click();
  await named(page, "button", "More ways to save").click();
  await page.getByRole("menuitem", { name: /^Revert/u }).click();
  await expectVisible(named(page, "button", "Show balance"));
});

test("a forecast compares two lines, each with its own accounts", async ({ app }) => {
  const { page } = app;
  await seed(app);
  await open(app, "balance-forecast");
  await named(page, "button", "Compare lines").click();
  await expectCount(page.getByRole("button", { name: /^Remove/u }), 1);
  await named(page, "button", "Add line").click();
  await expectCount(page.getByRole("button", { name: /^Remove/u }), 2);
  await expectVisible(page.getByText("Line 2").first());
});

test("a tag is made, renamed and deleted", async ({ app }) => {
  const { page } = app;
  await open(app, "tags");
  await named(page, "button", "New tag").click();
  const name = page.getByRole("dialog").getByRole("textbox", { name: "Name" });
  await name.fill("#trip");
  await name.press("Enter");
  await page.getByRole("button", { name: /#trip/u }).click();
  await name.fill("travel");
  await expectVisible(page.getByText("Notes that use #trip will say #travel."));
  await named(page, "button", "Save").click();
  await expectVisible(page.getByRole("button", { name: /#travel/u }));
  await page.getByRole("checkbox", { name: "Select #travel" }).click();
  await page.getByRole("button", { name: /^Delete/u }).click();
  await expectHidden(page.getByRole("button", { name: /#travel/u }));
});

test("crossover follows its assumptions", async ({ app }) => {
  const { page } = app;
  await seed(app);
  await open(app, "crossover");
  const rate = page.getByRole("textbox", { name: "Safe withdrawal rate" });
  await rate.fill("5.5");
  await rate.press("Enter");
  await expectEventually(() => page.url().includes("0.055"), true);
  await page.reload();
  await expectEventually(() => rate.inputValue(), "5.5");
});

test("budget analysis downloads its months", async ({ app }) => {
  const { page } = app;
  await seed(app);
  await open(app, "budget-analysis");
  const download = page.waitForEvent("download");
  await named(page, "button", "Export CSV").click();
  const file = await download;
  await expectEventually(() => file.suggestedFilename(), "Budget Analysis.csv");
});
