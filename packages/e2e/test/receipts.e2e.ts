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

const lineOf = (page: Page, text: string) =>
  page.getByRole("region", { name: "Lines" }).getByRole("button", { name: text, exact: true });

const categoryOfLine = (page: Page, text: string) =>
  page.getByRole("combobox", { name: `Category of ${text}`, exact: true });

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
    await expectVisible(lineOf(page, text));
  };

  const budgetCategory = async (line: string, category: string) => {
    const select = categoryOfLine(page, line);
    await select.click();
    await page.getByRole("option", { name: category, exact: true }).click();
    await expectValues(select, [category]);
    await expectCount(page.getByRole("option"), 0);
  };
  await addLine("Bread", "10.00");
  await addLine("Dish soap", "20.00");
  await budgetCategory("Bread", "Food");
  await budgetCategory("Dish soap", "General");
  await expectVisible(page.getByText("Paid by Corner Grocer", { exact: true }));
  await expectVisible(page.getByText("Food 10.00 · General 20.00"));
  await page.getByRole("button", { name: "Apply to transaction" }).click();
  await expectVisible(page.getByText("Applied to the transaction"));
  const checks = page.getByRole("list", { name: "Checks" });
  await expectVisible(checks.getByText("Applied", { exact: true }));
  await expectCount(checks.getByRole("img", { name: "Passed" }), 5);
  await openAccount(page, "Checking", "970.00");
  await expectVisible(page.getByRole("button", { name: "Split (2)" }));
  await page.getByRole("button", { name: "Split (2)" }).click();
  await expectValues(page.getByLabel("Split category", { exact: true }), ["Food", "General"]);
  await expectValues(page.getByLabel("Split amount", { exact: true }), ["-10.00", "-20.00"]);
  const pane = panelOf(page);
  await expectVisible(pane.getByText("2 lines · Applied", { exact: true }));
  await expectVisible(pane.getByText("Dish soap", { exact: true }));
  await pane.getByRole("link", { name: "Open", exact: true }).click();
  await page.waitForURL(/\/receipts\/./u);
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
  await expectVisible(page.getByText("Applied by itself", { exact: true }));
});

test("the alerts, the search and the sort narrow the list, on the server", async ({ app }) => {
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
  await page.getByRole("link", { name: /^1 receipt doesn't add up/u }).click();
  await page.waitForURL(/[?&]check=off/u);
  await expectVisible(filters.getByText("1 of 1"));
  await page.getByRole("button", { name: "Stop showing doesn't add up" }).click();
  await page.waitForURL(`${app.url}/receipts`);
  await expectVisible(filters.getByText("3 of 3"));
  await page.getByRole("searchbox", { name: "Search lines, notes, stores" }).fill("tea");
  await expectVisible(filters.getByText("1 of 1"));
  await page.getByRole("searchbox", { name: "Search lines, notes, stores" }).fill("");
  await expectVisible(filters.getByText("3 of 3"));
  await page.getByRole("button", { name: "Sort by Total" }).click();
  const first = page.locator('[data-record^="receipt"]').first();
  await expectVisible(first.getByText("10.00"));
  await expectVisible(first.getByText("1.20 off").last());
  await page.keyboard.press("n");
  await expectVisible(panelOf(page).getByRole("heading", { name: "New receipt" }));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Find payments" }).click();
  await expectVisible(page.getByText("No new payment to link"));
  const row = page.getByRole("button", { name: /^Options for Hardware Barn/u });
  await row.click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await expectVisible(page.getByRole("dialog").getByText(/the ledger does not change/u));
  await page.getByRole("dialog").getByRole("button", { name: "Delete receipt" }).click();
  await expectVisible(filters.getByText("2 of 2"));
});

test("a line is edited in the pane, and adjusting balances the receipt", async ({ app }) => {
  const { page, run } = app;
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
    lines: [{ text: "Bread", lineTotal: 1000 }],
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  await lineOf(page, "Bread").click();
  const pane = panelOf(page);
  await pane.getByRole("textbox", { name: "Line total" }).fill("8.80");
  await pane.getByRole("button", { name: "Save" }).click();
  await expectHidden(pane.getByRole("textbox", { name: "Line total" }));
  await expectVisible(page.getByText("1.20 missing from the total."));
  await page.getByRole("button", { name: "Balance with an adjustment" }).click();
  await expectHidden(page.getByText("1.20 missing from the total."));
  const sums = page.getByRole("region", { name: "Sums" });
  await expectVisible(sums.getByRole("img", { name: "Adds up to the total" }));
  await expectValues(sums.getByRole("textbox", { name: "Description" }), ["Difference"]);
  await expectEventually(async () => {
    const { status } = await run("get_receipt", { id: receipt.id });
    return status.balanced;
  }, true);
});

test("a receipt's payment is confirmed, ruled out, or was not in this book", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -1000,
    payee: "Zettle Payments",
  });
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  const payment = page.getByRole("region", { name: "Payment" });
  await expectVisible(payment.getByText("Paid by Zettle Payments?"));
  await payment.getByRole("button", { name: "Not this one" }).click();
  await expectVisible(payment.getByText("No payment found"));
  await payment.getByRole("button", { name: "1 you ruled out" }).click();
  await payment.getByRole("button", { name: "Link", exact: true }).click();
  await expectVisible(payment.getByText("Paid by Zettle Payments", { exact: true }));
  await payment.getByRole("button", { name: "Payment actions" }).click();
  await page.getByRole("menuitem", { name: "Unlink" }).click();
  await payment.getByRole("button", { name: "Paid in cash" }).click();
  await expectVisible(payment.getByText("No transaction in this book pays it."));
  await expectHidden(payment.getByText("No payment found"));
  await payment.getByRole("button", { name: "Look for a payment" }).click();
  await expectVisible(payment.getByText("No payment found"));
});

test("a payment reeve linked says so until a person confirms it", async ({ app }) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  await run("create_transaction", {
    account: checking.id,
    date: today(),
    amount: -1000,
    payee: "Corner Grocer",
  });
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  const payment = page.getByRole("region", { name: "Payment" });
  await expectVisible(payment.getByText("Linked by itself"));
  await payment.getByRole("button", { name: "Payment actions" }).click();
  await page.getByRole("menuitem", { name: "Confirm link" }).click();
  await expectHidden(payment.getByText("Linked by itself"));
  await expectVisible(payment.getByText("Paid by Corner Grocer", { exact: true }));
  await payment.getByRole("button", { name: "Payment actions" }).click();
  await expectVisible(page.getByRole("menuitem", { name: "Unlink" }));
  await expectCount(page.getByRole("menuitem", { name: "Confirm link" }), 0);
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
  await expectVisible(page.getByText("Applied to the transaction"));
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
  await page.goto(`${app.url}/receipts?range=1`);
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
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("checkbox", { name: "Ready to apply" }).click();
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
  const category = categoryOfLine(page, "Bread");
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
  await lineOf(page, "Bread").click();
  const product = panelOf(page).getByRole("combobox", { name: "Product" });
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
  await lineOf(page, "Loaf").click();
  const product = panelOf(page).getByRole("combobox", { name: "Product" });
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
  await page.getByRole("button", { name: "Edit receipt" }).click();
  const total = panelOf(page).getByRole("textbox", { name: "Total paid" });
  await total.fill("0");
  await total.press("Enter");
  await expectVisible(page.getByText("Enter what the receipt came to."));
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

test("one pick gives every line without a category the same one", async ({ app }) => {
  const { page, run } = app;
  const groups = await run("list_categories", {});
  const food = present(present(groups[0]).categories.find(({ name }) => name === "Food"));
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1500,
    lines: [
      { text: "Bread", lineTotal: 600, budgetCategoryId: food.id },
      { text: "Dish soap", lineTotal: 400 },
      { text: "Sponge", lineTotal: 500 },
    ],
  });
  await page.goto(`${app.url}/receipts/${receipt.id}`);
  await expectVisible(page.getByText("2 lines without a category."));
  await page.getByRole("combobox", { name: "Category for the rest" }).click();
  await page.getByRole("option", { name: "General", exact: true }).click();
  await expectHidden(page.getByText("2 lines without a category."));
  const { lines } = await run("get_receipt", { id: receipt.id });
  expect(lines.map(({ text, effectiveBudgetCategory }) => [text, effectiveBudgetCategory])).toEqual(
    [
      ["Bread", "Food"],
      ["Dish soap", "General"],
      ["Sponge", "General"],
    ],
  );
});
