// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";

test("a book's settings save as they are changed, and show at once", async ({ app }) => {
  const { page, run } = app;
  await page.goto(`${app.url}/settings/general`);
  const main = page.getByRole("main");
  const name = main.getByRole("textbox").first();

  await name.fill(" Household ");
  await name.blur();
  await expectVisible(main.getByText("Household, envelope budget", { exact: true }));
  await expectEventually(() => name.inputValue(), "Household");

  const depth = page.getByRole("spinbutton", { name: "Category nesting depth" });
  const kept = await depth.inputValue();
  await depth.fill("0");
  await depth.blur();
  await expectEventually(() => depth.inputValue(), kept);

  await main.getByRole("combobox").filter({ hasText: "1,234,567.89" }).click();
  await page.getByRole("option", { name: "1.234.567,89" }).click();
  await expectEventually(async () => {
    const { settings } = await run("get_book", {});

    return [settings.name, settings.numberFormat];
  }, ["Household", "dot-comma"]);
});

test("a book is deleted only after a confirmation", async ({ app }) => {
  const { page, run } = app;
  await run("create_book", { name: "Kept" });
  await run("create_book", { name: "Trial" });
  await page.goto(`${app.url}/settings/books`);

  const remove = page.getByRole("main").getByRole("button", { name: "Delete", disabled: false });
  await remove.click();
  const confirm = page.getByRole("alertdialog", { name: "Delete Trial?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expectHidden(confirm);
  await remove.click();
  await confirm.getByRole("button", { name: "Delete book" }).click();
  await expectHidden(confirm);

  await expectVisible(page.getByRole("main").getByText("1 book on this computer"));
  await expectEventually(async () => {
    const books = await run("list_books", {});

    return books.map((book) => book.name);
  }, ["Kept"]);
});

test("a link to a heading scrolls there, within a document and on arrival", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/docs/brand`);
  const typography = page.getByRole("heading", { name: "Typography", level: 2 });

  const isNearTop = async () => {
    const box = await typography.boundingBox();

    return box !== null && box.y > 0 && box.y < 300;
  };

  await expectEventually(isNearTop, false);
  await page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Typography" })
    .click();
  await expectEventually(isNearTop, true);
  await page.goto("about:blank");
  await page.goto(`${app.url}/docs/brand#typography`);
  await expectEventually(isNearTop, true);
});
