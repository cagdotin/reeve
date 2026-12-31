// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expect } from "vitest";
import { addMonths, currentMonth, today } from "@reeve/contract/rules";
import {
  expectEventually,
  expectText,
  expectValues,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import { inOrder, present } from "../src/steps.ts";

test("budgeting an amount to a category takes it from To Budget", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  const month = today().slice(0, 7);
  await page.goto(`${app.url}/budget`);
  await expectVisible(page.getByRole("button", { name: "To Budget 1,000.00" }));
  const food = page.getByRole("textbox", { name: `Food budgeted in ${month}` });
  await food.fill("250");
  await food.press("Enter");
  await expectVisible(page.getByRole("button", { name: "To Budget 750.00" }));
  await expectVisible(page.getByRole("button", { name: "Food balance", exact: true }));
  await expectText(page.getByRole("button", { name: "Food balance" }), "250.00");
  await page.reload();
  await expectVisible(page.getByRole("button", { name: "To Budget 750.00" }));
  await expectValues(food, ["250.00"]);
});

test("switching to another window keeps a half-typed amount, and leaving the cell saves it once", async ({
  app,
}) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  const month = today().slice(0, 7);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") {
      writes.push(request.postData() ?? "");
    }
  });
  await page.goto(`${app.url}/budget`);
  const food = page.getByRole("textbox", { name: `Food budgeted in ${month}` });
  await food.click();
  await food.pressSequentially("25");
  await food.dispatchEvent("blur");
  await food.dispatchEvent("focus");
  await food.pressSequentially("0");
  await expectValues(food, ["250"]);
  await expectVisible(page.getByRole("button", { name: "To Budget 1,000.00" }));
  await page.keyboard.press("Tab");
  await expectVisible(page.getByRole("button", { name: "To Budget 750.00" }));
  expect(writes, "one write, of the whole amount").toHaveLength(1);
  expect(writes[0]).toContain("25000");
});

test("a cell nobody typed in never overwrites a change made from another window", async ({
  app,
}) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  const month = today().slice(0, 7);
  const groups = await run("list_categories", {});
  const food = present(
    groups.flatMap(({ categories }) => categories).find(({ name }) => name === "Food"),
  );
  await page.goto(`${app.url}/budget`);
  const cell = page.getByRole("textbox", { name: `Food budgeted in ${month}` });
  await cell.click();
  await cell.dispatchEvent("blur");
  await run("set_budget", { month, category: food.id, amount: 6000 });
  await expectVisible(page.getByRole("button", { name: "To Budget 940.00" }));
  await cell.dispatchEvent("focus");
  await page.keyboard.press("Tab");
  await expectValues(cell, ["60.00"]);
  await expectVisible(page.getByRole("button", { name: "To Budget 940.00" }));
});

test("a category's budget menu changes only that category", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  const month = today().slice(0, 7);
  const groups = await run("list_categories", {});
  const [first, second] = present(groups.find((group) => !group.isIncome)).categories;
  await run("set_budget", { month, category: present(first).id, amount: 5000 });
  await run("set_budget", { month, category: present(second).id, amount: 7000 });
  await page.goto(`${app.url}/budget`);
  const firstCell = page.getByRole("textbox", {
    name: `${present(first).name} budgeted in ${month}`,
  });
  await expectValues(firstCell, ["50.00"]);
  await firstCell.hover();
  await page
    .getByRole("button", { name: `${present(first).name} budget actions for ${month}` })
    .click();
  await page.getByRole("menuitem", { name: "Set budgets to zero" }).click();
  await expectValues(firstCell, [""]);
  await expectValues(
    page.getByRole("textbox", { name: `${present(second).name} budgeted in ${month}` }),
    ["70.00"],
  );
});

for (const theme of ["dark", "light"] as const) {
  test(`in ${theme}, the budget has no background of its own`, async ({ app }) => {
    const { page, run } = app;
    await run("create_account", { name: "Checking", balance: 100_000 });
    const { id: group } = await run("create_category_group", { name: "Usual" });
    await run("create_category", { name: "Food", groupId: group });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(`${app.url}/budget`);
    const painted = (name: string) =>
      page
        .getByText(name, { exact: true })
        .first()
        .evaluate((start) => {
          const body = getComputedStyle(document.body);
          const fills: string[] = [];
          for (
            let at: Element | null = start;
            at !== null && at.getAttribute("data-slot") !== "page";
            at = at.parentElement
          ) {
            const fill = getComputedStyle(at).backgroundColor;
            if (fill !== "rgba(0, 0, 0, 0)" && fill !== body.backgroundColor) {
              fills.push(fill);
            }
          }
          return `${body.backgroundImage} ${fills.length}`;
        });
    await expectVisible(page.getByText("Food", { exact: true }).first());
    await expectEventually(() => painted("Food"), "none 0");
    await expectEventually(() => painted("Usual"), "none 0");
  });
}

test("the budget's months and hidden categories are options in one menu", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  await page.goto(`${app.url}/budget`);
  const view = page.getByRole("button", { name: /^Budget view/u });
  await view.click();
  const next = addMonths(currentMonth(), 1);
  await page.getByRole("menuitem", { name: /^Next month/u }).click();
  await expectEventually(() => new URL(page.url()).searchParams.get("month"), next);
  await page.getByRole("menuitemradio", { name: "2 months" }).click();
  await expectVisible(page.getByRole("menuitemradio", { name: "2 months", checked: true }));
  await expectVisible(page.getByRole("button", { name: /^Budget view.*–/u }));
  await page.getByRole("menuitem", { name: /^This month/u }).click();
  await expectEventually(() => new URL(page.url()).searchParams.get("month"), currentMonth());
  await expectVisible(page.getByRole("menuitemcheckbox", { name: "Show hidden categories" }));
});

for (const theme of ["light", "dark"] as const) {
  test(`in ${theme}, scrolling months keeps the page alert and category divider in place`, async ({
    app,
  }) => {
    const { page, run } = app;
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 1000, height: 700 });
    const account = await run("create_account", { name: "Checking", balance: 100_000 });
    await run("create_transaction", { account: account.id, date: today(), amount: -100 });
    await page.goto(`${app.url}/budget`);
    await page.getByRole("button", { name: /^Budget view/u }).click();
    await page.getByRole("menuitemradio", { name: "3 months" }).click();
    await page.keyboard.press("Escape");
    const alert = page.getByRole("status").filter({ hasText: "uncategorized" });
    await expectVisible(alert);
    const before = await alert.boundingBox();
    const viewport = page
      .locator('[data-slot="scroll-area-viewport"]')
      .filter({ has: page.getByRole("main") });
    await expectEventually(
      () => viewport.evaluate((node) => node.scrollWidth - node.clientWidth >= 150),
      true,
    );
    await viewport.evaluate((node) => {
      node.scrollLeft = 150;
    });
    await expectEventually(() => viewport.evaluate((node) => node.scrollLeft), 150);
    await expectEventually(async () => {
      const box = await alert.boundingBox();
      return box?.x;
    }, present(before).x);
    await expectEventually(async () => {
      const box2 = await alert.boundingBox();
      return box2?.width;
    }, present(before).width);
    const category = page.getByText("Category", { exact: true });
    await expectEventually(
      () => category.evaluate((node) => getComputedStyle(node).borderRightWidth),
      "1px",
    );
    await expectEventually(
      () => category.evaluate((node) => Math.round(node.getBoundingClientRect().left)),
      Math.round(present(await viewport.boundingBox()).x),
    );
    await page.setViewportSize({ width: 1000, height: 400 });
    await viewport.evaluate((node) => {
      node.scrollTop = 100;
    });
    await expectEventually(() => viewport.evaluate((node) => node.scrollTop), 100);
    await expectEventually(async () => {
      const box3 = await alert.boundingBox();
      return box3?.y;
    }, present(before).y);
  });
}

test("the budget fills the window beside the rail", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${app.url}/budget`);
  await expectVisible(page.getByRole("button", { name: /^To Budget/u }));
  await expectEventually(
    () =>
      page.evaluate(() => {
        const main = document.querySelector("main");
        const room = main?.closest('[data-slot="page"]');
        return main === null || room === null || room === undefined
          ? null
          : Math.round(room.clientWidth - main.clientWidth);
      }),
    0,
  );
});

test("a row moves with the keyboard, and Escape puts it back", async ({ app }) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  const groups = await run("list_categories", {});
  const [first, second] = present(groups.find((group) => !group.isIncome)).categories;
  const order = async () => {
    const after = await run("list_categories", {});
    return present(after.find((group) => !group.isIncome))
      .categories.slice(0, 2)
      .map(({ id }) => id);
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${app.url}/budget`);
  const handle = page.getByRole("button", { name: `Move ${present(first).name}`, exact: true });
  await handle.focus();
  await page.keyboard.press("Space");
  await expectVisible(page.locator('[data-slot="drag-label"]'));
  await inOrder([1, 2, 3, 4], () => page.keyboard.press("ArrowDown"));
  await expectVisible(page.locator('[data-slot="drop-line"]'));
  await page.keyboard.press("Escape");
  await expectVisible(page.getByText(`Cancelled moving ${present(first).name}.`));
  await expectEventually(order, [present(first).id, present(second).id]);
  await handle.focus();
  await page.keyboard.press("Space");
  await expectVisible(page.locator('[data-slot="drag-label"]'));
  await inOrder([1, 2, 3, 4], () => page.keyboard.press("ArrowDown"));
  await page.keyboard.press("Space");
  await expectEventually(order, [present(second).id, present(first).id]);
});

test("a group's note opens from its card, is saved on leaving, and marks the row", async ({
  app,
}) => {
  const { page, run } = app;
  await run("create_account", { name: "Checking", balance: 100_000 });
  const groups = await run("list_categories", {});
  const { id, name } = present(groups.find((group) => !group.isIncome));
  await page.goto(`${app.url}/budget`);
  await page.getByText(name, { exact: true }).first().hover();
  await page.getByRole("button", { name: `${name} options`, exact: true }).click();
  await page.getByRole("button", { name: "Add note…" }).click();
  await page.getByPlaceholder("Notes").fill("Keep an eye on this");
  await page.keyboard.press("Escape");
  await expectVisible(page.getByRole("button", { name: "Edit note", exact: true }));
  await expectEventually(async () => {
    const after = await run("list_categories", {});
    return after.find((group) => group.id === id)?.notes;
  }, "Keep an eye on this");
});

test("an overspent category is covered from another", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const month = currentMonth();
  const groups = await run("list_categories", {});
  const [first, second] = present(groups.find((group) => !group.isIncome)).categories;
  await run("set_budget", { month, category: present(second).id, amount: 9000 });
  await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -2500,
    category: present(first).id,
  });
  await page.goto(`${app.url}/budget`);
  const balance = (name: string) =>
    page.getByRole("button", { name: `${name} balance`, exact: true });
  await expectText(balance(present(first).name), "-25.00");
  await balance(present(first).name).click();
  await page.getByRole("menuitem", { name: "Cover overspending" }).click();
  const dialog = page.getByRole("dialog", { name: `Cover ${present(first).name}'s overspending` });
  await dialog.getByRole("combobox", { name: "From" }).click();
  await page.getByRole("option", { name: present(second).name, exact: true }).click();
  await dialog.getByRole("button", { name: "Cover", exact: true }).click();
  await expectText(balance(present(first).name), "0.00");
  await expectText(balance(present(second).name), "65.00");
});
