// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import type { Page } from "playwright-core";
import { expect } from "vitest";
import { addDays, today } from "@reeve/contract/rules";
import {
  expectCount,
  expectEventually,
  expectHidden,
  expectValues,
  expectVisible,
  openAccount,
  test,
} from "../src/fixtures.ts";
import { present } from "../src/steps.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEAQH/7yMK/gAAAABJRU5ErkJggg==",
  "base64",
);

const photo = { name: "till.png", mimeType: "image/png", buffer: PNG };

const notAPhoto = { name: "notes.png", mimeType: "image/png", buffer: Buffer.from("milk") };

const panelOf = (page: Page) => page.getByRole("region", { name: "Panel", exact: true });

const choose = async (page: Page, button: string, files: readonly (typeof photo)[]) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button }).click();
  const opened = await chooser;
  await opened.setFiles([...files]);
};

test("a receipt linked to a transaction and applied splits it in the register", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -3000,
    payee: "Corner Grocer",
  });
  await page.goto(`${app.url}/receipts`);
  await page.getByRole("button", { name: "New receipt" }).click();
  const create = panelOf(page);
  await create.getByRole("combobox", { name: "Store" }).fill("Corner Grocer");
  await page.keyboard.press("Tab");
  await create.getByRole("textbox", { name: "Total paid" }).fill("30.00");
  await create.getByRole("button", { name: "Create receipt" }).click();
  const addLine = async (text: string, total: string) => {
    await page.getByRole("textbox", { name: "New line text" }).fill(text);
    await page.getByRole("textbox", { name: "New line total" }).fill(total);
    await page.getByRole("textbox", { name: "New line total" }).press("Enter");
    await expectVisible(page.getByRole("group", { name: text }));
  };

  const budgetCategory = async (line: string, category: string) => {
    const select = page
      .getByRole("group", { name: line })
      .getByRole("combobox", { name: "Budget category" });
    await select.click();
    await page.getByRole("option", { name: category, exact: true }).click();
    await expectValues(select, [category]);
  };
  await addLine("Bread", "10.00");
  await addLine("Dish soap", "20.00");
  await budgetCategory("Bread", "Food");
  await budgetCategory("Dish soap", "General");
  await expectVisible(page.getByRole("button", { name: "Unlink" }));
  await page.getByRole("button", { name: "Apply to transaction" }).click();
  await expectVisible(page.getByText("The transaction carries this split."));
  await openAccount(page, "Checking", "970.00");
  await expectVisible(page.getByRole("button", { name: "Split (2)" }));
  await page.getByRole("button", { name: "Split (2)" }).click();
  await expectValues(page.getByLabel("Split category", { exact: true }), ["Food", "General"]);
  await expectValues(page.getByLabel("Split amount", { exact: true }), ["-10.00", "-20.00"]);
});

test("with the setting on, a receipt applies itself when it is ready", async ({ app }) => {
  const { page, run } = app;
  await page.goto(`${app.url}/settings/general`);
  const toggle = page.getByRole("switch", { name: "Apply receipts automatically" });
  await toggle.click();
  await expectVisible(
    page.getByRole("switch", { name: "Apply receipts automatically", checked: true }),
  );
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const tx = await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -1500,
    payee: "Corner Grocer",
  });
  const groups = await run("list_categories", {});
  const food = present(groups[0]).categories.find((category) => category.name === "Food");
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1500,
    lines: [{ text: "Bread", lineTotal: 1500, budgetCategoryId: present(food).id }],
    payments: [{ transactionId: tx.id }],
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  await expectVisible(page.getByText("Applied automatically: the transaction carries this split."));
});

test("the pipeline, checks and cards narrow the list, on the server", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const groups = await run("list_categories", {});
  const food = present(present(groups[0]).categories.find((category) => category.name === "Food"));
  await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
    lines: [{ text: "Bread", lineTotal: 880, budgetCategoryId: food.id }],
  });
  await run("create_receipt", {
    date: today(),
    payee: "Hardware Barn",
    total: 500,
    lines: [{ text: "Screws", lineTotal: 500, budgetCategoryId: food.id }],
  });

  const tx = await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -700,
    payee: "Corner Grocer",
  });

  await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 700,
    lines: [{ text: "Tea", lineTotal: 700, budgetCategoryId: food.id }],
    payments: [{ transactionId: tx.id }],
  });
  await page.goto(`${app.url}/receipts`);
  const filters = page.getByTestId("receipt-filters");
  await expectVisible(filters.getByText("3 of 3"));
  const toMatch = page.getByRole("button", { name: "1 match next" });
  await toMatch.click();
  await page.waitForURL(`${app.url}/receipts?stage=match`);
  await expectVisible(filters.getByText("1 of 1"));
  await expectVisible(page.getByRole("link", { name: "Hardware Barn" }));
  await toMatch.click();
  await page.waitForURL(`${app.url}/receipts`);
  await expectVisible(filters.getByText("3 of 3"));
  await page.getByRole("link", { name: "1 don't add up" }).click();
  await page.waitForURL(/[?&]check=off/u);
  await expectVisible(filters.getByText("1 of 1"));
  await expectVisible(page.getByRole("button", { name: "Stop showing doesn't add up" }));
  await page.getByRole("button", { name: "Stop showing doesn't add up" }).click();
  await expectVisible(filters.getByText("3 of 3"));
  await page.getByRole("button", { name: /^Hardware Barn, /u }).click();
  await expectVisible(filters.getByText("1 of 1"));
  await page.getByRole("button", { name: /^Hardware Barn, /u }).click();
  await page.getByRole("searchbox", { name: "Search lines, notes, stores" }).fill("tea");
  await expectVisible(filters.getByText("1 of 1"));
  await page.getByRole("searchbox", { name: "Search lines, notes, stores" }).fill("");
  await expectVisible(filters.getByText("3 of 3"));
  await page.getByRole("button", { name: "Sort by Total" }).click();
  const first = page.getByTestId("receipt-filters").locator("~ div").first();
  await expectVisible(first.getByText("10.00"));
  await expectVisible(
    page.getByRole("button", { name: "Unbalanced, Unmatched, Categorized, Not applied" }),
  );
  await page.keyboard.press("n");
  await expectVisible(panelOf(page).getByRole("heading", { name: "New receipt" }));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Auto-match" }).click();
  await expectVisible(page.getByText("Linked 0 receipts"));
  const row = page.getByRole("button", { name: /^Options for Hardware Barn/u });
  await row.click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await expectVisible(page.getByRole("dialog").getByText(/the ledger does not change/u));
  await page.getByRole("dialog").getByRole("button", { name: "Delete receipt" }).click();
  await expectVisible(filters.getByText("2 of 2"));
});

test("a receipt's summary follows the typing, and adjusting balances it", async ({ app }) => {
  const { page, run } = app;
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
    lines: [{ text: "Bread", lineTotal: 1000 }],
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  const summary = page.getByRole("region", { name: "Summary" });
  await expectVisible(summary.getByRole("heading", { name: "Link a payment" }));
  const total = page.getByRole("group", { name: "Bread" }).getByRole("textbox", {
    name: "Line total",
  });
  await total.fill("8.80");
  await expectVisible(summary.getByRole("heading", { name: "1.20 off" }));
  await total.press("Enter");
  await expectVisible(page.getByText("1.20 missing from the total."));
  await page.getByRole("button", { name: "Balance with an adjustment" }).click();
  await expectVisible(page.getByText("The lines and adjustments add up to the total."));
  await expectVisible(summary.getByRole("heading", { name: "Link a payment" }));
});

test("a photo can be added, opened and removed", async ({ app }) => {
  const { page, run } = app;
  const { receipt } = await run("create_receipt", { date: today(), total: 100 });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  await choose(page, "Add photos", [notAPhoto, photo]);
  await expectVisible(page.getByText("notes.png was not attached"));
  await expectVisible(page.getByRole("img", { name: "till.png" }));
  await page.getByRole("img", { name: "till.png" }).click();
  await expectVisible(page.getByRole("button", { name: "Zoom in" }));
  await page.keyboard.press("Escape");
  await page.getByRole("region", { name: "Photo" }).hover();
  await page.getByRole("button", { name: "Delete photo" }).click();
  await expectVisible(page.getByText("No photo yet. Drop one here."));
});

test("the palette starts a receipt, which keeps its good photos when one is refused", async ({
  app,
}) => {
  const { page, run } = app;
  await page.goto(`${app.url}/budget`);
  await expectVisible(page.getByRole("heading", { level: 1 }));
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("new receipt");
  await page.keyboard.press("Enter");
  await page.waitForURL(`${app.url}/receipts`);
  const create = panelOf(page);
  await create.getByRole("combobox", { name: "Store" }).fill("Corner Grocer");
  await create.getByRole("textbox", { name: "Total paid" }).fill("12.50");
  await choose(page, "Choose photos", [notAPhoto, photo]);
  await expectVisible(create.getByText("till.png"));
  await create.getByRole("button", { name: "Create receipt" }).click();
  await page.waitForURL(/\/receipts\/./u);
  await expectVisible(page.getByText("notes.png was not attached"));
  await expectVisible(page.getByRole("img", { name: "till.png" }));
  await expectEventually(async () => {
    const { receipts } = await run("list_receipts", {});
    return receipts.map(({ payee, photoCount, total }) => [payee, total, photoCount]);
  }, [["Corner Grocer", 1250, 1]]);
});

test("deleting asks first, says the split stays, and leaves the split", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const tx = await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -3000,
    payee: "Corner Grocer",
  });
  const groups = await run("list_categories", {});
  const named = (name: string) =>
    present(present(groups[0]).categories.find((each) => each.name === name)).id;
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 3000,
    lines: [
      { text: "Bread", lineTotal: 1000, budgetCategoryId: named("Food") },
      { text: "Soap", lineTotal: 2000, budgetCategoryId: named("General") },
    ],
    payments: [{ transactionId: tx.id }],
  });
  await run("apply_receipt_to_transaction", { id: receipt.id });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  await page.getByRole("button", { name: "Receipt actions" }).click();
  await page.getByRole("menuitem", { name: "Delete receipt…" }).click();
  const dialog = page.getByRole("dialog");
  await expectVisible(dialog.getByText(/keeps the split this receipt wrote/u));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expectVisible(page.getByRole("heading", { name: "Finished" }));
  await page.getByRole("button", { name: "Receipt actions" }).click();
  await page.getByRole("menuitem", { name: "Delete receipt…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete receipt" }).click();
  await page.waitForURL(`${app.url}/receipts`);
  await expectVisible(page.getByText(/Receipts itemize what a transaction bought/u));
  await expectEventually(async () => {
    const { rows } = await run("list_transactions", { account: checking.id, limit: 10 });
    const row = rows.find((each) => each.transactionId === tx.id);
    return JSON.stringify(row).includes("Food");
  }, true);
});

test("a search looks across all time, and filters offer it", async ({ app }) => {
  const { page, run } = app;
  const old = addDays(today(), -200);
  await run("create_receipt", {
    date: old,
    payee: "Corner Grocer",
    total: 500,
    lines: [{ text: "Old cheese", lineTotal: 500 }],
  });
  await run("create_receipt", {
    date: today(),
    payee: "Hardware Barn",
    total: 900,
    lines: [{ text: "Screws", lineTotal: 900 }],
  });
  await page.goto(`${app.url}/receipts`);
  const filters = page.getByTestId("receipt-filters");
  await expectVisible(filters.getByText("1 of 1"));
  const search = page.getByRole("searchbox", { name: "Search lines, notes, stores" });
  await search.fill("cheese");
  await expectVisible(page.getByRole("link", { name: "Corner Grocer" }));
  await expectVisible(filters.getByText("Searching all time"));
  await search.fill("nothing like this");
  await expectVisible(page.getByText("No receipt matches, in all time."));
  await search.fill("");
  await expectHidden(filters.getByText("Searching all time"));
  await page.getByRole("button", { name: "Hardware Barn, " }).first().waitFor();
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("checkbox", { name: "Matched, not applied" }).click();
  await page.keyboard.press("Escape");
  await expectVisible(page.getByText("No receipt matches in this range."));
  await page.getByRole("button", { name: "Show all time" }).click();
  await expectVisible(filters.getByText("0 of 0"));
  await expectHidden(page.getByRole("button", { name: "Show all time" }));
});

test("switching to another window keeps what a line's pickers hold", async ({ app }) => {
  const { page, run } = app;
  const groups = await run("list_categories", {});
  const food = present(present(groups[0]).categories.find(({ name }) => name === "Food"));
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
    lines: [{ text: "Bread", lineTotal: 1000, budgetCategoryId: food.id }],
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  const line = page.getByRole("group", { name: "Bread" });
  const category = line.getByRole("combobox", { name: "Budget category" });
  await category.click();
  await category.fill("");
  await category.dispatchEvent("focusout");
  await category.dispatchEvent("focusin");
  await expectValues(category, [""]);
  const categoryOf = async () => {
    const { lines } = await run("get_receipt", { id: receipt.id });
    return present(lines[0]).budgetCategoryId;
  };
  expect(await categoryOf(), "nothing is saved while the window is elsewhere").toBe(food.id);
  await page.keyboard.press("Escape");
  await page.reload();
  const product = line.getByRole("combobox", { name: "Product" });
  await product.click();
  const similar = page.getByRole("checkbox", { name: "Also set it on other lines like this" });
  await similar.click();
  await product.fill("Rye");
  await product.dispatchEvent("focusout");
  await product.dispatchEvent("focusin");
  await expectValues(product, ["Rye"]);
  await expectVisible(
    page.getByRole("checkbox", { name: "Also set it on other lines like this", checked: false }),
  );
});

test("the product picker offers nothing of an earlier search while the next is on its way", async ({
  app,
}) => {
  const { page, run } = app;
  await run("create_product", { name: "Brush" });
  await run("create_product", { name: "Bread" });
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
    lines: [{ text: "Loaf", lineTotal: 1000 }],
  });
  const held = Promise.withResolvers<null>();
  await page.route(/query=Brea/u, async (route) => {
    await held.promise;
    await route.continue();
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  const product = page
    .getByRole("group", { name: "Loaf" })
    .getByRole("combobox", { name: "Product" });
  await product.click();
  await product.fill("Br");
  await expectVisible(page.getByRole("option", { name: "Brush" }));
  await product.fill("Brea");
  await expectHidden(page.getByRole("option", { name: "Brush" }));
  held.resolve(null);
  await page.getByRole("option", { name: "Bread", exact: true }).click();
  await expectValues(product, ["Bread"]);
});

test("a receipt's total can't be zero, wherever it is typed", async ({ app }) => {
  const { page, run } = app;
  const refused = await run("create_receipt", { date: today(), total: 0 })
    .then(() => "created")
    .catch(String);
  if (!refused.includes("can't be zero")) {
    throw new Error(`A zero total was not refused: ${refused}`);
  }
  const { receipt } = await run("create_receipt", { date: today(), total: 100 });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  await expectVisible(page.getByText("A cash purchase needs a transaction on a cash account"));
  const total = page.getByRole("textbox", { name: "Total paid" });
  await total.fill("0");
  await total.press("Enter");
  await expectVisible(page.getByText("A receipt's total can't be zero: enter what was paid"));
  await expectEventually(async () => {
    const receipt2 = await run("get_receipt", { id: receipt.id });
    return receipt2.total;
  }, 100);
  await page.goto(`${app.url}/receipts`);
  await page.getByRole("button", { name: "New receipt" }).click();
  await page.getByPlaceholder("0.00").fill("0");
  await expectVisible(page.getByRole("button", { name: "Create receipt", disabled: true }));
  await page.getByPlaceholder("0.00").fill("1.50");
  await expectVisible(page.getByRole("button", { name: "Create receipt", disabled: false }));
});

test("custom dates narrow the table and the figures over it", async ({ app }) => {
  const { page, run } = app;
  await run("create_receipt", { date: "2024-02-10", payee: "Old Shop", total: 1200 });
  await run("create_receipt", { date: "2024-06-10", payee: "Later Shop", total: 3400 });
  await page.goto(`${app.url}/receipts`);
  const filters = page.getByTestId("receipt-filters");
  await page.getByRole("combobox", { name: "Date range" }).click();
  await page.getByRole("option", { name: "Custom dates" }).click();
  await filters.getByRole("textbox", { name: "From" }).fill("2024-02-01");
  await filters.getByRole("textbox", { name: "To" }).fill("2024-02-29");
  await expectVisible(filters.getByText("1 of 1"));
  await expectVisible(page.getByRole("link", { name: "Old Shop" }));
  await expectHidden(page.getByRole("link", { name: "Later Shop" }));
  await page.getByRole("combobox", { name: "Date range" }).click();
  await page.getByRole("option", { name: "All time" }).click();
  await expectHidden(filters.getByRole("textbox", { name: "From" }));
  await expectVisible(filters.getByText("2 of 2"));
});

test("a row's Attach receipt links a receipt near it, or starts one from it", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const groceries = await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -4520,
    payee: "Corner Grocer",
  });
  await run("create_transaction", {
    account: checking.id,
    date: addDays(today(), -1),
    amount: -820,
    payee: "Bakery",
  });
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 4520,
  });
  await run("unlink_receipt_payment", { receipt: receipt.id, transaction: groceries.id });
  const actions = page.getByRole("button", { name: "Transaction actions" });
  const dialog = page.getByRole("dialog", { name: "Attach a receipt" });
  await page.goto(`${app.url}/accounts/${checking.id}`);
  await actions.nth(0).click();
  await page.getByRole("menuitem", { name: "Attach receipt…" }).click();
  await dialog.getByRole("button", { name: "Link", exact: true }).click();
  await expectHidden(dialog);
  await actions.nth(0).click();
  await expectVisible(page.getByRole("menuitem", { name: "Open receipt" }));
  await page.keyboard.press("Escape");
  await actions.nth(2).click();
  await page.getByRole("menuitem", { name: "Attach receipt…" }).click();
  await dialog.getByRole("button", { name: "New receipt from this transaction" }).click();
  const create = panelOf(page);
  await expectValues(create.getByRole("combobox", { name: "Store" }), ["Bakery"]);
  await create.getByRole("button", { name: "Create receipt" }).click();
  await page.waitForURL(/\/receipts\/./u);
  await expectEventually(async () => {
    const { receipts } = await run("list_receipts", {});
    return receipts.map(({ status, total }) => `${total} paid ${status.paidAmount}`).toSorted();
  }, ["4520 paid 4520", "820 paid 820"]);
});

test("each line still without a category gets its own in the receipt's steps", async ({ app }) => {
  const { page, run } = app;
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
    lines: [
      { text: "Bread", lineTotal: 600 },
      { text: "Dish soap", lineTotal: 400 },
    ],
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  const steps = page.getByLabel("Finishing this receipt");
  const pickers = steps.getByRole("combobox", { name: "Budget category" });
  await expectCount(pickers, 2);
  await pickers.nth(1).click();
  await page.getByRole("option", { name: "General", exact: true }).click();
  await expectCount(pickers, 1);
  await expectVisible(steps.getByText("Bread", { exact: true }));
  const { lines } = await run("get_receipt", { id: receipt.id });
  expect(lines.map(({ text, effectiveBudgetCategory }) => [text, effectiveBudgetCategory])).toEqual(
    [
      ["Bread", null],
      ["Dish soap", "General"],
    ],
  );
});
