// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { addMonths, currentMonth, firstDay } from "@reeve/contract/rules";
import type { Page } from "playwright-core";
import { expectEventually, expectVisible, test } from "../src/fixtures.ts";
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

const named = (page: Page, role: "button", name: string) =>
  page.getByRole(role, { name, exact: true });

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
