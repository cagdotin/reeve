// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { addDays, addMonths, currentMonth, today } from "@reeve/contract/rules";
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { expectNothingCutOff } from "./looks.ts";
import { inOrder } from "../src/steps.ts";
import { DatabaseSync } from "node:sqlite";

const monthsAgo = (months: number, day: number) =>
  `${addMonths(currentMonth(), -months)}-${String(day).padStart(2, "0")}`;

const seedAccount = async (run: App["run"]) => {
  const account2 = await run("create_account", { name: "Checking", balance: 500_000 });
  return account2.id;
};

test("the table lists schedules by urgency, and post and skip move them on", async ({ app }) => {
  const { page, run } = app;
  const account = await seedAccount(run);
  await run("create_schedule", {
    name: "Car tax",
    account,
    amount: -18_500,
    amountOp: "is",
    date: addDays(today(), -4),
  });

  const rent = await run("create_schedule", {
    name: "Rent",
    account,
    amount: -120_000,
    amountOp: "is",
    date: addDays(today(), 3),
    frequency: "monthly",
  });

  const gym = await run("create_schedule", {
    name: "Gym",
    account,
    amount: -3500,
    amountOp: "isapprox",
    date: addDays(today(), 20),
    frequency: "monthly",
  });
  await page.goto(`${app.url}/schedules`);
  await expectVisible(page.getByText("Missed", { exact: true }).first());
  await expectVisible(page.getByText("~35.00"));
  await expectVisible(page.getByText("3 of 3"));
  await page.getByRole("button", { name: "Rent", exact: true }).hover();
  await page.getByRole("button", { name: "Skip Rent" }).click();
  await expectEventually(async () => {
    const schedule = await run("get_schedule", { id: rent.id });
    return schedule.nextDate !== rent.nextDate;
  }, true);
  await page.getByRole("button", { name: "Gym", exact: true }).hover();
  await page.getByRole("button", { name: "Post Gym" }).click();
  await expectEventually(async () => {
    const schedule2 = await run("get_schedule", { id: gym.id });
    return schedule2.nextDate !== gym.nextDate;
  }, true);
  await expectEventually(async () => {
    const transactions = await run("list_transactions", { account });
    return transactions.rows.filter((row: { amount: number }) => row.amount === -3500).length;
  }, 1);
});

test("a repeating transaction found in the history hides from its alert and comes back", async ({
  app,
}) => {
  const { page, run } = app;
  const account = await seedAccount(run);
  await inOrder([4, 3, 2, 1], async (months) => {
    await run("create_transaction", {
      account,
      date: monthsAgo(months, 10),
      amount: -2199,
      payee: "Adobe",
    });
  });
  await page.goto(`${app.url}/schedules`);
  const alert = page
    .getByRole("status")
    .filter({ hasText: "1 repeating transaction has no schedule" });
  const found = page.getByRole("dialog", { name: "Found in your history" });
  await alert.getByRole("button", { name: "Review" }).click();
  await found.getByRole("button", { name: "Hide Adobe" }).click();
  await expectHidden(alert);
  await expectVisible(found.getByRole("button", { name: "Show 1 hidden" }));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Show them" }).click();
  await expectVisible(alert);
});

test("the page fits a phone with no sideways scroll", async ({ app }) => {
  const { page, run } = app;
  const account = await seedAccount(run);
  await run("create_schedule", {
    name: "Rent",
    account,
    amount: -120_000,
    amountOp: "is",
    date: addDays(today(), 3),
    frequency: "monthly",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/schedules`);
  await expectVisible(page.getByRole("button", { name: "Rent", exact: true }));
  await expectNothingCutOff(page);
});

test("a schedule reeve cannot read says why, instead of being due", async ({ app }) => {
  const { page, run } = app;
  const account = await seedAccount(run);
  const rent = await run("create_schedule", {
    name: "Rent",
    account,
    amount: -120_000,
    date: today(),
    frequency: "monthly",
  });
  const { file } = await run("get_book", {});
  const client = new DatabaseSync(file);
  client.prepare("UPDATE rules SET conditions = 'null' WHERE id = ?").run(rent.ruleId);
  client.close();
  await page.goto(`${app.url}/schedules`);
  const alert = page.getByRole("status").filter({ hasText: "reeve cannot read all of 1 schedule" });
  await expectVisible(alert.getByText("Rent: Its date cannot be read"));
  await expectVisible(page.getByText("Cannot be read", { exact: true }));
  await expectHidden(page.getByText("Due today", { exact: true }));
});
