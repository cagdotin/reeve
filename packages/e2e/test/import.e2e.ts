// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expect } from "vitest";
import {
  expectAccountBalance,
  expectCount,
  expectHidden,
  expectText,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import { inOrder } from "../src/steps.ts";

const bankFile = `${import.meta.dirname}/../fixtures/bank.csv`;

test("a CSV bank file imports through the import dialog", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 10_000 });
  await page.goto(`${app.url}/accounts/${checking.id}`);
  await expectAccountBalance(page, "Checking", "100.00");
  await page.getByRole("button", { name: "Account actions" }).click();
  await page.getByRole("menuitem", { name: "Import transactions…" }).click();
  const dialog = page.getByRole("dialog", { name: "Import into Checking" });
  await dialog.getByLabel("Choose a bank file…").setInputFiles(bankFile);
  await expectText(dialog.getByRole("combobox", { name: "Date column" }), "Date");
  await expectText(dialog.getByRole("combobox", { name: "Amount column" }), "Amount");
  await expectCount(dialog.getByRole("checkbox", { name: "Import this row" }), 3);
  await dialog.getByRole("button", { name: "Import 3 transactions" }).click();
  await expectVisible(page.getByText("Imported 3 new, updated 0"));
  await expectHidden(dialog);
  await expectAccountBalance(page, "Checking", "1,474.65");
  await inOrder(["Corner Grocer", "Acme Payroll", "City Power"], async (payee) => {
    await expectVisible(page.getByRole("button", { name: payee, exact: true }));
  });
});

test("the import dialog asks for the date order a file does not tell", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking" });
  await page.goto(`${app.url}/accounts/${checking.id}`);
  await page.getByRole("button", { name: "Account actions" }).click();
  await page.getByRole("menuitem", { name: "Import transactions…" }).click();
  const dialog = page.getByRole("dialog", { name: "Import into Checking" });
  await dialog.getByLabel("Choose a bank file…").setInputFiles({
    name: "bank.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Date,Payee,Amount\n03/04/2026,Grocer,12.50-\n05/04/2026,Cafe,n/a\n"),
  });
  await expectVisible(dialog.getByText("The dates in this file fit more than one order."));
  await expectCount(dialog.getByRole("checkbox", { name: "Import this row" }), 0);
  await dialog.getByRole("combobox", { name: "Date order" }).click();
  await page.getByRole("option", { name: "DD MM YYYY" }).click();
  await expectVisible(dialog.getByText("row 2: Unable to read the amount n/a"));
  await dialog.getByRole("button", { name: "Import 1 transaction" }).click();
  await expectVisible(page.getByText("Imported 1 new, updated 0"));
  const { rows } = await run("list_transactions", { account: checking.id });
  expect(rows.map((row) => [row.date, row.amount])).toEqual([["2026-04-03", -1250]]);
});
