// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { addDays, today } from "@reeve/contract/rules";
import type { Locator, Page, Route } from "playwright-core";
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { expectWordsReadIn } from "./looks.ts";
import { present, storageFailureBody } from "../src/steps.ts";

const REGISTER = "**/api/books/*/transactions**";

const strips = (page: Page) => page.locator('[data-slot="page-alerts"] > [data-variant]');

const expectShownVariants = (page: Page, variants: readonly string[]) =>
  expectEventually(
    () =>
      strips(page).evaluateAll((all) =>
        [...new Set(all.map((each) => each.getAttribute("data-variant") ?? ""))].toSorted(),
      ),
    variants,
  );

const failed = (route: Route) =>
  route.fulfill({
    status: 500,
    contentType: "application/json",
    body: storageFailureBody("The disk is gone"),
  });

const missedRent = async (run: App["run"]) => {
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  await run("create_schedule", {
    name: "Rent",
    account: checking.id,
    amount: -50_000,
    amountOp: "is",
    date: addDays(today(), -4),
    dateOp: "is",
    payee: "Landlord",
  });
  return checking;
};

const top = async (locator: Locator) => present(await locator.boundingBox()).y;

test("a failure stacks above a warning, and only the failure interrupts", async ({ app }) => {
  const { page, run } = app;
  const checking = await missedRent(run);
  await page.goto(`${app.url}/accounts/${checking.id}`);
  const missed = page.getByRole("status").filter({ hasText: "1 missed schedule" });
  await expectVisible(missed);
  const kept = page.getByRole("main").getByText("Starting Balance").first();
  await expectVisible(kept);
  await page.route(REGISTER, failed);
  await run("create_transaction", { account: checking.id, date: today(), amount: -100 });
  const failure = page.getByRole("alert").filter({ hasText: "This could not be refreshed" });
  await expectVisible(failure);
  await expectVisible(kept);
  await expectVisible(missed);
  await expectEventually(async () => (await top(failure)) < (await top(missed)), true);
  await expectEventually(
    () =>
      strips(page).evaluateAll((all) => [
        ...new Set(
          all.map((each) => `${each.getAttribute("data-variant")} ${each.getAttribute("role")}`),
        ),
      ]),
    ["warning status", "error alert"],
  );
  await page.unroute(REGISTER);
  await run("create_transaction", { account: checking.id, date: today(), amount: -200 });
  await expectHidden(failure);
  await expectVisible(missed);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`in ${colorScheme}, every strip's words read at 4.5:1 over its tint`, async ({ app }) => {
    const { page, run } = app;
    await page.emulateMedia({ colorScheme });
    const checking = await missedRent(run);
    await page.goto(`${app.url}/accounts/${checking.id}`);
    await expectVisible(page.getByRole("status").filter({ hasText: "1 missed schedule" }));
    await page.route(REGISTER, failed);
    await run("create_transaction", { account: checking.id, date: today(), amount: -100 });
    await expectVisible(page.getByRole("alert").filter({ hasText: "This could not be refreshed" }));
    await expectShownVariants(page, ["error", "warning"]);
    await expectWordsReadIn(page, colorScheme);
    await page.goto(`${app.url}/?dashboard=gone`);
    await expectVisible(
      page.getByRole("status").filter({ hasText: "That dashboard no longer exists" }),
    );
    await expectShownVariants(page, ["info"]);
    await expectWordsReadIn(page, colorScheme);
  });
}
