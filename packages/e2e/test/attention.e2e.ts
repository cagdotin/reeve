// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { addDays, today } from "@reeve/contract/rules";
import type { Locator, Page, Route } from "playwright-core";
import {
  expectCount,
  expectEventually,
  expectHidden,
  expectVisible,
  test,
} from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { expectWordsReadIn } from "./looks.ts";
import { inOrder, present, storageFailureBody } from "../src/steps.ts";

const REGISTER = "**/api/books/*/transactions**";

const ACTIVITY = "**/api/books/*/rules/activity**";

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

test("a refresh that fails while the connection is down says so once, as the connection", async ({
  app,
}) => {
  const { page, run } = app;
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  await run("create_account", { name: "Savings", balance: 50_000, onBudget: false });
  await inOrder(["kept rule", "doomed rule"], async (notes) => {
    await run("create_rule", {
      conditions: [{ field: "account", op: "is", value: checking.id }],
      actions: [{ op: "set", field: "notes", value: notes }],
      recategorize: false,
    });
  });
  await page.route("**/api/events**", (route) => route.abort("connectionrefused"));
  await page.goto(`${app.url}/rules`);
  const kept = page.getByRole("main").getByText("kept rule").first();
  await expectVisible(kept);
  const connection = page.getByRole("status").filter({ hasText: "Reconnecting…" });
  await expectVisible(connection);
  let refusals = 0;
  await page.route(ACTIVITY, (route) => {
    refusals += 1;
    return route.abort("connectionrefused");
  });
  await page.getByRole("button", { name: /doomed rule/u }).hover();
  await page.getByRole("button", { name: "Rule 2 options" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await page
    .getByRole("dialog", { name: "Delete this rule?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expectEventually(() => refusals >= 1, true);
  await page.waitForTimeout(500);
  await expectVisible(kept);
  await expectVisible(connection);
  await expectCount(page.getByText("This could not be refreshed"), 0);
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
