// @effect-diagnostics asyncFunction:off nodeBuiltinImport:off -- Vitest test bodies drive Playwright, whose browser API is Promise-only, and the built site is read from disk to answer it.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { currentMonth } from "@reeve/contract/rules";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, expect } from "vitest";
import { expectValues, expectVisible, test } from "../../../packages/e2e/src/fixtures.ts";

const ORIGIN = "https://reeve.test";

const DEMO = `${ORIGIN}/reeve/demo/`;

const TYPES = new Map([
  [".css", "text/css"],
  [".html", "text/html"],
  [".js", "text/javascript"],
  [".svg", "image/svg+xml"],
  [".wasm", "application/wasm"],
]);

const site = mkdtempSync(path.join(tmpdir(), "reeve-e2e-landing-"));

beforeAll(() => {
  const landing = path.join(import.meta.dirname, "..");
  const build = (...options: readonly string[]) =>
    execFileSync("pnpm", ["exec", "vite", "build", "--logLevel", "error", ...options], {
      cwd: landing,
    });
  build("--outDir", site);
  build("--config", "vite.demo.ts", "--outDir", path.join(site, "demo"));
});

afterAll(() => {
  rmSync(site, { recursive: true });
});

const openSite = async (browser: Browser) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  const problems: string[] = [];
  page.on("pageerror", ({ message }) => problems.push(message));
  await page.route("**/*", async (route) => {
    const { pathname } = new URL(route.request().url());
    const asked = path.join(site, pathname.replace(/^\/reeve\//u, "/"));
    const file = pathname.endsWith("/") ? path.join(asked, "index.html") : asked;
    if (pathname.startsWith("/reeve/") && existsSync(file) && path.extname(file) !== "") {
      await route.fulfill({
        body: readFileSync(file),
        contentType: TYPES.get(path.extname(file)) ?? "application/octet-stream",
      });
      return;
    }
    if (route.request().resourceType() !== "document") {
      problems.push(`asked a server for ${pathname}`);
    }
    await route.fulfill({
      status: 404,
      body: readFileSync(path.join(site, "demo/index.html")),
      contentType: "text/html",
    });
  });
  return { page, problems };
};

const budgetedForRent = (page: Page) =>
  page.getByRole("textbox", { name: `Rent budgeted in ${currentMonth()}` });

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Pages" });

test("the landing page opens the demo, whose links stay inside it", async ({ browser }) => {
  const { page, problems } = await openSite(browser);
  await page.goto(`${ORIGIN}/reeve/`);
  await page.getByRole("link", { name: "Try the demo" }).click();
  const visit = async (name: string, address: string) => {
    await sidebar(page).getByRole("link", { name, exact: true }).click();
    await page.waitForURL(`${DEMO}${address}`);
  };
  await visit("Budget", "budget");
  await visit("Accounts", "accounts/all");
  await visit("Purchases", "receipts");
  await page.goto(`${DEMO}schedules`);
  await expectVisible(page.getByText("Climbing gym", { exact: true }));
  expect(problems).toEqual([]);
});

test("a change outlives a reload, and resetting the demo takes it back", async ({ browser }) => {
  const { page, problems } = await openSite(browser);
  await page.goto(`${DEMO}budget`);
  const rent = budgetedForRent(page);
  await expectValues(rent, ["1,240.00"]);
  await rent.fill("1200");
  await page.keyboard.press("Tab");
  await expectVisible(page.getByRole("button", { name: "To Budget 102.40" }));
  await page.reload();
  await expectValues(budgetedForRent(page), ["1,200.00"]);
  await page.getByRole("button", { name: /Demo budget/u }).click();
  await page.getByRole("menuitem", { name: "Reset the demo" }).click();
  await expectValues(budgetedForRent(page), ["1,240.00"]);
  expect(problems).toEqual([]);
});

test("the demo says why it cannot keep a receipt photo", async ({ browser }) => {
  const { page, problems } = await openSite(browser);
  await page.goto(`${DEMO}receipts`);
  await page.locator('a[href*="/receipts/"]').first().click();
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  const chooser = await choosing;
  await chooser.setFiles({
    name: "groceries.png",
    mimeType: "image/png",
    buffer: readFileSync(path.join(import.meta.dirname, "../../web/public/favicon-32.png")),
  });
  await expectVisible(
    page.getByText("The demo runs inside this page and cannot do that.", { exact: false }),
  );
  expect(problems).toEqual([]);
});

test("an address that is nowhere leads to the landing page", async ({ browser }) => {
  const { page } = await openSite(browser);
  await page.goto(`${ORIGIN}/reeve/nowhere`);
  await page.waitForURL(`${ORIGIN}/reeve/`);
});
