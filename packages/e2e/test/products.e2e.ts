// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import type { Page } from "playwright-core";
import type { Input } from "@reeve/contract/operations";
import { addDays, today } from "@reeve/contract/rules";
import {
  expectEventually,
  expectHidden,
  expectText,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";

const panelOf = (page: Page) => page.getByRole("region", { name: "Panel", exact: true });

type ReceiptLines = NonNullable<Input<"create_receipt">["lines"]>;

const daysAgo = (days: number) => addDays(today(), -days);

const seed = async ({ run }: App) => {
  const dairy = await run("create_item_category", { name: "Dairy" });
  const milk = await run("create_product", {
    name: "Milk",
    unit: "l",
    size: 1,
    sizeUnit: "l",
    itemCategoryId: dairy.id,
  });
  const oat = await run("create_product", { name: "Oat drink", unit: "l", parentId: milk.id });
  const rice = await run("create_product", { name: "Rice", unit: "kg", itemCategoryId: dairy.id });
  const bare = await run("create_product", { name: "Bare thing" });
  const twin = await run("create_product", { name: "bare-thing" });
  const jam = await run("create_product", { name: "Old jam" });
  const buy = (date: string, payee: string, lines: ReceiptLines) =>
    run("create_receipt", {
      date,
      payee,
      total: lines.reduce((sum, line) => sum + (line.lineTotal ?? 0), 0),
      lines,
    });

  await buy(daysAgo(120), "Hofer", [
    { text: "Milk", productId: milk.id, quantity: 1, lineTotal: 100 },
    { text: "Rice", productId: rice.id, quantity: 1, unit: "kg", lineTotal: 400 },
    { text: "Jam", productId: jam.id, lineTotal: 300 },
  ]);
  await buy(daysAgo(20), "Hofer", [
    { text: "Milk", productId: milk.id, quantity: 1, lineTotal: 150 },
    { text: "Rice", productId: rice.id, quantity: 2, unit: "kg", lineTotal: 600 },
    { text: "Bare", productId: bare.id, lineTotal: 90 },
    { text: "Oat", productId: oat.id, quantity: 1, unit: "l", lineTotal: 210 },
  ]);
  await buy(daysAgo(10), "Billa", [
    { text: "Milk", productId: milk.id, quantity: 1, lineTotal: 170 },
    { text: "PFAND", lineTotal: 25 },
    { text: "Butter block", lineTotal: 300 },
  ]);
  await buy(daysAgo(5), "Billa", [
    { text: "PFAND", lineTotal: 25 },
    { text: "Mystery", lineTotal: 75 },
  ]);
  return { dairy, milk, oat, rice, bare, twin };
};

test("the page is a list: open problems on top, then what was bought last", async ({ app }) => {
  const { page, run } = app;
  await seed(app);
  await page.goto(`${app.url}/products`);
  const row = (name: string) => page.getByRole("checkbox", { name: `Select ${name}` });
  await expectVisible(row("Milk"));
  await expectVisible(row("Old jam"));
  await expectText(page.getByRole("combobox", { name: "Date range" }), "All time");
  await expectVisible(page.getByText("−25%"));
  await expectHidden(row("Oat drink"));
  await page.getByRole("button", { name: "Show the kinds of Milk" }).click();
  await expectVisible(row("Oat drink"));
  const attention = page.getByRole("status");
  await attention.getByRole("link", { name: /likely duplicates/u }).click();
  await expectVisible(row("bare-thing"));
  await expectHidden(row("Milk"));
  await row("Bare thing").click();
  await row("bare-thing").click();
  await page.getByRole("button", { name: "Merge…" }).click();
  const dialog = page.getByRole("dialog");
  await expectText(dialog.getByRole("heading"), "Merge 2 products");
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "Bare thing", exact: true }).click();
  await dialog.getByRole("button", { name: "Merge" }).click();
  await page.waitForURL(/\/products\/[^/?]+$/u);
  await expectEventually(async () => {
    const products2 = await run("list_products", {});
    return products2.products.some((each) => each.name === "bare-thing");
  }, false);
  await page.goto(`${app.url}/products?range=3`);
  await expectVisible(row("Milk"));
  await expectHidden(row("Old jam"));
  await expectVisible(page.getByText("1 more bought before this range"));
  await page.getByRole("searchbox", { name: "Search products" }).fill("jam");
  await expectVisible(row("Old jam"));
  await page.getByRole("searchbox", { name: "Search products" }).fill("");
  await page.getByRole("button", { name: "Show all time" }).click();
  await expectVisible(row("Old jam"));
  await page.getByRole("button", { name: "More for products" }).click();
  await page.getByRole("menuitem", { name: "Item spending" }).click();
  await page.waitForURL(/\/reports\/items/u);
});

test("a click anywhere on a product's row opens it", async ({ app }) => {
  const { page } = app;
  const { rice } = await seed(app);
  await page.goto(`${app.url}/products`);
  const change = page.getByText("−25%");
  await change.click();
  await page.waitForURL(`${app.url}/products/${rice.id}`);
  await page.goBack();
  await expectVisible(change);
  const box = await change.boundingBox();
  await page.mouse.click((box?.x ?? 0) - 200, (box?.y ?? 0) + 5);
  await page.waitForURL(`${app.url}/products/${rice.id}`);
});

test("the old addresses still lead to the moved prices and the unassigned lines", async ({
  app,
}) => {
  const { page } = app;
  await seed(app);
  await page.goto(`${app.url}/products?tab=changes`);
  await expectVisible(page.getByRole("button", { name: "Show all products" }));
  await expectVisible(page.getByRole("checkbox", { name: "Select Rice" }));
  await expectHidden(page.getByRole("checkbox", { name: "Select Bare thing" }));
  await page.getByRole("button", { name: "Show all products" }).click();
  await page.waitForURL(`${app.url}/products`);
  await expectVisible(page.getByRole("checkbox", { name: "Select Bare thing" }));
  await page.goto(`${app.url}/products?tab=unassigned`);
  await expectVisible(page.getByRole("button", { name: "Back to all products" }));
  await expectVisible(page.getByText("Mystery"));
  await page.getByRole("button", { name: "Back to all products" }).click();
  await page.waitForURL(`${app.url}/products`);
});

test("assigning a line takes a click, and lines printed alike go with it", async ({ app }) => {
  const { page, run } = app;
  const { rice } = await seed(app);
  await run("update_product", { id: rice.id, aliases: [{ text: "Mystery" }] });
  await page.goto(`${app.url}/products`);
  await page
    .getByRole("status")
    .getByRole("link", { name: "4 lines without a product, 1 matches a known name" })
    .click();
  await page.waitForURL(/tab=unassigned/u);
  await expectVisible(page.getByText("× 2"));
  await page.getByRole("button", { name: "1 with a known name" }).click();
  await expectHidden(page.getByText("× 2"));
  await page.getByRole("button", { name: "Show every line without a product" }).click();
  await expectVisible(page.getByText("× 2"));
  await page.getByRole("button", { name: "Assign Rice to Mystery" }).click();
  await expectHidden(page.getByText("Mystery"));
  await expectEventually(async () => {
    const unassignedLines = await run("list_unassigned_lines", {});
    return unassignedLines.total;
  }, 3);
  await page.getByRole("combobox", { name: "Product" }).first().fill("Deposit");
  await page.getByText("Create “Deposit”").click();
  await expectEventually(async () => {
    const products2 = await run("list_products", { query: "Deposit" });
    return products2.products.length;
  }, 1);
  await expectEventually(async () => {
    const unassignedLines2 = await run("list_unassigned_lines", {});
    return unassignedLines2.total < 3;
  }, true);
});

test("a product's page says where to buy, and its fields, aliases and kinds are easy to edit", async ({
  app,
}) => {
  const { page, run } = app;
  const { milk, dairy } = await seed(app);
  await run("update_product", { id: milk.id, aliases: [{ text: "VOLLMILCH" }] });
  await page.goto(`${app.url}/products/${milk.id}`);
  const price = page.getByRole("region", { name: "Price" });
  await expectVisible(price.getByText(/^Cheapest lately: /u));
  await expectVisible(page.getByRole("application", { name: "Price per L, by store" }));
  const stores = page.getByRole("region", { name: "Stores" });
  const billa = stores.getByRole("button", { name: /^Billa/u });
  await billa.click();
  await expectVisible(page.getByRole("button", { name: "Show every store" }));
  await expectVisible(page.getByRole("link", { name: /^Receipt of /u }).first());
  await page.getByRole("button", { name: "Show every store" }).click();
  await page
    .getByRole("link", { name: /^Receipt of /u })
    .first()
    .click();
  await page.waitForURL(/\/receipts\//u);
  await page.goto(`${app.url}/products/${milk.id}`);
  const details = page.getByRole("region", { name: "Details" });
  await expectVisible(details.getByText("Dairy"));
  await details.getByRole("button", { name: "Kind, notes" }).click();
  const form = panelOf(page);
  await form.getByRole("textbox", { name: "Notes" }).fill("Fresh only");
  await form.getByRole("button", { name: "Save" }).click();
  await expectVisible(details.getByText("Fresh only"));
  await expectEventually(async () => {
    const product = await run("get_product", { id: milk.id });
    return product.itemCategoryId;
  }, dairy.id);
  await expectVisible(details.getByRole("button", { name: "Kind", exact: true }));
  const names = page.getByRole("region", { name: "Names on receipts" });
  await expectVisible(names.getByText("VOLLMILCH"));
  await names.getByRole("button", { name: "Add name" }).click();
  await page.getByRole("textbox", { name: "Alias text" }).fill("MILCH 1L");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expectVisible(names.getByText("MILCH 1L"));
  await names.getByRole("button", { name: "Reject VOLLMILCH" }).click();
  await expectEventually(async () => {
    const product2 = await run("get_product", { id: milk.id });
    return product2.aliases.find((each) => each.text === "VOLLMILCH")?.rejected;
  }, true);
  await names.getByRole("button", { name: "Delete MILCH 1L" }).click();
  await expectHidden(names.getByText("MILCH 1L"));
  const kinds = page.getByRole("region", { name: "Kinds" });
  await expectVisible(kinds.getByRole("link", { name: "Oat drink" }));
  await kinds.getByRole("combobox").click();
  await page.getByRole("option", { name: "Rice" }).click();
  await expectVisible(kinds.getByRole("link", { name: "Rice" }));
  await kinds.getByRole("button", { name: "Take Oat drink out" }).click();
  await expectHidden(kinds.getByRole("link", { name: "Oat drink" }));
});

test("an open product keeps the tabs, and its own leads back to the list as it was", async ({
  app,
}) => {
  const { page } = app;
  const { rice } = await seed(app);
  await page.goto(`${app.url}/products?range=6`);
  await page.getByRole("link", { name: "Rice", exact: true }).click();
  await page.waitForURL(`${app.url}/products/${rice.id}`);
  const tabs = page.getByRole("navigation", { name: "Section" });
  await expectVisible(page.getByRole("heading", { level: 1, name: "Rice" }));
  await tabs.getByRole("link", { name: "Products" }).click();
  await page.waitForURL(`${app.url}/products?range=6`);
  await tabs.getByRole("link", { name: "Products" }).click();
  await page.waitForURL(`${app.url}/products`);
});

test("a product bought on one day has no chart, and Edit opens its fields", async ({ app }) => {
  const { page } = app;
  const { bare } = await seed(app);
  await page.goto(`${app.url}/products/${bare.id}`);
  await expectVisible(page.getByText(/^Bought once\. The price chart starts/u));
  await expectHidden(page.getByRole("application"));
  await expectHidden(page.getByRole("region", { name: "Kinds" }));
  await page.getByRole("button", { name: "Edit product" }).click();
  await expectVisible(panelOf(page).getByRole("textbox", { name: "Notes" }));
});

test("deleting a product says what becomes of its lines, and they do go back", async ({ app }) => {
  const { page, run } = app;
  const { oat, milk } = await seed(app);
  const unassignedLines = await run("list_unassigned_lines", {});
  const before = unassignedLines.total;
  await page.goto(`${app.url}/products/${milk.id}`);
  await page.getByRole("button", { name: "Product actions" }).click();
  await page.getByRole("menuitem", { name: "Delete product…" }).click();
  const dialog = page.getByRole("dialog");
  await expectVisible(dialog.getByText(/3 purchase lines stay on their receipts/u));
  await expectVisible(dialog.getByText(/go back to the unassigned lines/u));
  await expectVisible(dialog.getByText(/1 purchase line on its kinds stays on its kind/u));
  await expectVisible(dialog.getByText(/Any without an item category of its own loses Dairy/u));
  await expectVisible(dialog.getByText("You can undo this."));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expectEventually(async () => {
    const product2 = await run("get_product", { id: milk.id });
    return product2.name;
  }, "Milk");
  await page.getByRole("button", { name: "Product actions" }).click();
  await page.getByRole("menuitem", { name: "Delete product…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await page.waitForURL(`${app.url}/products`);
  await expectEventually(async () => {
    const unassignedLines2 = await run("list_unassigned_lines", {});
    return unassignedLines2.total;
  }, before + 3);
  await expectEventually(async () => {
    const product3 = await run("get_product", { id: oat.id });
    return product3.parentId;
  }, null);
  await run("undo", {});
  await expectEventually(async () => {
    const product4 = await run("get_product", { id: milk.id });
    return product4.name;
  }, "Milk");
});

test("new products, archiving, and the item category tree", async ({ app }) => {
  const { page, run } = app;
  const { rice } = await seed(app);
  await page.goto(`${app.url}/products`);
  const rows = (name: string) => page.getByRole("checkbox", { name: `Select ${name}` });
  await page.getByRole("button", { name: `Rice options` }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expectHidden(rows("Rice"));
  await expectEventually(async () => {
    const product2 = await run("get_product", { id: rice.id });
    return product2.archived;
  }, true);
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("button", { name: "Status" }).click();
  await page.getByRole("checkbox", { name: /^Archived/u }).click();
  await page.keyboard.press("Escape");
  await expectVisible(rows("Rice"));
  await page.getByRole("button", { name: "More for products" }).click();
  await page.getByRole("menuitem", { name: "Item categories…" }).click();
  const tree = page.getByRole("dialog");
  await expectVisible(tree.getByText("Dairy"));
  await page.keyboard.press("Escape");
  await expectHidden(tree);
  await page.getByRole("button", { name: "New product" }).click();
  const form = panelOf(page);
  await form.getByRole("textbox", { name: "Name" }).fill("Saffron");
  await form.getByRole("button", { name: "Create product" }).click();
  await page.waitForURL(/\/products\/[^/?]+$/u);
  await expectVisible(page.getByText(/No purchases yet/u).first());
});

test("a search finds aliases, and Archive on a mixed selection archives all of it", async ({
  app,
}) => {
  const { page, run } = app;
  const { milk, oat, rice } = await seed(app);
  await run("update_product", { id: rice.id, aliases: [{ text: "BASMATI 1KG" }] });
  await run("update_product", { id: milk.id, archived: true });
  await page.goto(`${app.url}/products`);
  const search = page.getByRole("searchbox", { name: "Search products" });
  await search.fill("basmati");
  await expectVisible(page.getByRole("link", { name: "Rice", exact: true }));
  await expectHidden(page.getByRole("link", { name: "Bare thing", exact: true }));
  await search.fill("");
  await page.getByRole("button", { name: "Show the kinds of Milk" }).click();
  await page.getByRole("checkbox", { name: "Select Milk" }).click();
  await page.getByRole("checkbox", { name: "Select Oat drink" }).click();
  await expectVisible(page.getByRole("button", { name: "Unarchive" }));
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expectEventually(async () => {
    const product = await run("get_product", { id: oat.id });
    return product.archived;
  }, true);
  await expectEventually(async () => {
    const product2 = await run("get_product", { id: milk.id });
    return product2.archived;
  }, true);
});
