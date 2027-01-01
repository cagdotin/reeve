// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { addMonths, currentMonth } from "@reeve/contract/rules";
import { monthName } from "@reeve/contract/targets";
import { expectHidden, expectText, expectValues, expectVisible, test } from "../src/fixtures.ts";

test("a category's target, set in the editor and applied, budgets the month", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 500_000 });
  const month = currentMonth();
  const due = addMonths(month, 2);
  await page.goto(`${app.url}/budget`);
  const food = page.getByRole("textbox", { name: `Food budgeted in ${month}` });
  await food.hover();
  await page.getByRole("button", { name: "Food options" }).click();
  await page.getByRole("button", { name: "Set a target…" }).click();
  const dialog = page.getByRole("dialog", { name: "Targets for Food" });
  await dialog.getByRole("button", { name: /Save up by a date/u }).click();
  await dialog.getByRole("textbox", { name: "How much" }).fill("900");
  await dialog.getByLabel("Needed by").fill(due);
  await expectVisible(dialog.getByText(`Save 900.00 by ${monthName(due)}`));
  await expectText(
    dialog.getByText(/this budgets/u),
    `In ${monthName(month)} this budgets 300.00.`,
  );
  await dialog.getByRole("button", { name: "Save" }).click();
  await expectVisible(dialog.getByText("Saved"));
  const groups = await run("list_categories", {});
  const notes = groups.flatMap((group) => group.categories).find((c) => c.name === "Food")?.notes;
  if (notes !== `#template 900 by ${due}`) {
    throw new Error(`Food's note is ${notes}`);
  }
  await dialog.getByRole("button", { name: `Apply to ${monthName(month)} now` }).click();
  await expectHidden(dialog);
  await expectValues(food, ["300.00"]);
  await expectVisible(page.getByRole("button", { name: "Food targets" }));
});
