// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { today } from "@reeve/contract/rules";
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";
import { present, inOrder } from "../src/steps.ts";

test("the Learn header explains itself, and a payee links to its rules", async ({ app }) => {
  const { page, run } = app;
  const lidl = await run("create_payee", { name: "Lidl" });
  await run("create_payee", { name: "Aldi" });
  await run("create_rule", {
    stage: "default",
    conditionsOp: "and",
    conditions: [{ op: "is", field: "payee", value: lidl.id }],
    actions: [{ op: "set", field: "notes", value: "shop" }],
  });
  await page.goto(`${app.url}/payees`);
  await page.getByRole("combobox", { name: "Date range" }).click();
  await page.getByRole("option", { name: "All time" }).click();
  await page.getByRole("button", { name: "Learn categories: what this does" }).hover();
  await expectVisible(page.getByText("If 3 or more share a category"));
  await page.mouse.move(0, 0);
  await page.getByRole("link", { name: "Lidl rules" }).click();
  await page.waitForURL(/\/rules\?/u);
  await expectVisible(page.getByRole("button", { name: /payee is Lidl/u }));
});

test("the filters open the page and stick, and a header sorts the table", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking" });
  const names = Array.from({ length: 40 }, (_, i) => `Shop ${String(i).padStart(2, "0")}`);
  await inOrder(names.entries(), async ([i, payee]) => {
    await run("create_transaction", {
      account: checking.id,
      date: today(),
      amount: -(100 + i),
      payee,
    });
  });
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto(`${app.url}/payees`);
  const filters = page.getByTestId("payee-filters");
  await expectVisible(filters);
  await expectHidden(page.getByRole("region", { name: "Top payees" }));
  const viewport = page.locator('[data-slot="scroll-area-viewport"]:has([data-slot="page"])');
  await viewport.evaluate((element) => {
    element.scrollTop = 500;
  });
  const stuck = async () => {
    const [bar, area] = await Promise.all([filters.boundingBox(), viewport.boundingBox()]);
    return present(bar).y === present(area).y;
  };
  await expectEventually(stuck, true);
  await expectVisible(page.getByRole("button", { name: "Sort by Spent in the range" }));
  const first = () => page.getByRole("checkbox", { name: /^Select /u }).first();
  await page.getByRole("button", { name: "Sort by Payee" }).click();
  await expectEventually(() => first().getAttribute("aria-label"), "Select Shop 00");
  await page.getByRole("button", { name: "Sort by Payee" }).click();
  await expectEventually(() => first().getAttribute("aria-label"), "Select Shop 39");
  await page.getByRole("button", { name: "Sort by Spent in the range" }).click();
  await expectEventually(() => first().getAttribute("aria-label"), "Select Shop 39");
});

test("the table folds to the width it has, with nothing wider than the page", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking" });
  await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -100,
    payee: "Corner Grocer",
  });
  await page.goto(`${app.url}/payees`);
  const viewport = page.locator('[data-slot="scroll-area-viewport"]:has([data-slot="page"])');
  const fits = () => viewport.evaluate((element) => element.scrollWidth <= element.clientWidth);
  await inOrder([1440, 1100, 900, 390], async (width) => {
    await page.setViewportSize({ width, height: 800 });
    await expectVisible(page.getByRole("button", { name: "Corner Grocer options" }));
    await expectEventually(fits, true);
  });
  await expectVisible(page.getByRole("button", { name: "Sort by Last transaction" }));
  await expectHidden(page.getByRole("button", { name: "Sort by Spent in the range" }));
});

test("payees that look like one fit the review dialog, however long their names", async ({
  app,
}) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking" });
  await inOrder(
    [
      "Interspar",
      "Interspar Dankt",
      "Interspar    2361  K2   01.06. 19:44 Wien Hauptstrasse Filiale Nummer Zwei",
    ],
    async (payee) => {
      await run("create_transaction", {
        account: checking.id,
        date: today(),
        amount: -1000,
        payee,
      });
    },
  );
  await page.goto(`${app.url}/payees`);
  await page.getByRole("button", { name: "Review" }).click();
  const dialog = page.getByRole("dialog", { name: "Payees that look like one" });
  await expectVisible(dialog.getByRole("button", { name: "Merge into Interspar" }));
  await expectEventually(
    () =>
      dialog.evaluate((element) =>
        [element, ...element.querySelectorAll("*")].every(
          (each) =>
            !["auto", "scroll"].includes(getComputedStyle(each).overflowX) ||
            each.scrollWidth <= each.clientWidth,
        ),
      ),
    true,
  );
});
