// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import type { Input } from "@reeve/contract/operations";
import { today } from "@reeve/contract/rules";
import type { Page } from "playwright-core";
import { expectEventually, expectHidden, expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import { present } from "../src/steps.ts";

const seed = async (run: App["run"]) => {
  const checking = await run("create_account", { name: "Checking", balance: 100_000 });
  const savings = await run("create_account", {
    name: "Savings",
    balance: 50_000,
    onBudget: false,
  });
  const date = today();
  const spend = (account: string, payee: string) =>
    run("create_transaction", { account, date, amount: -1000, payee });
  await spend(checking.id, "Grocer");
  await spend(savings.id, "Grocer");
  await spend(checking.id, "Grocer Inc");
  await spend(savings.id, "Grocer Inc");
  await spend(savings.id, "Broker");
  await run("create_payee", { name: "Nobody Yet" });
  const payees = await run("list_payees", {});
  const payee = (name: string) => present(payees.find((each) => each.name === name)).id;
  const schedule = (name: string, account?: string) => {
    const fields = { name, amount: -500, amountOp: "is", date } as const;
    return run("create_schedule", account === undefined ? fields : { ...fields, account });
  };
  await schedule("Rent", checking.id);
  await schedule("Fund fee", savings.id);
  await schedule("Someday");
  const rule = (
    notes: string,
    conditionsOp: "and" | "or",
    conditions: Input<"create_rule">["conditions"],
  ) =>
    run("create_rule", {
      conditionsOp,
      conditions,
      actions: [{ op: "set", field: "notes", value: notes }],
      recategorize: false,
    });
  await rule("grocer anywhere", "and", [{ field: "payee", op: "is", value: payee("Grocer") }]);
  await rule("savings or broker", "or", [
    { field: "account", op: "is", value: savings.id },
    { field: "payee", op: "is", value: payee("Broker") },
  ]);
  await rule("broker on savings", "and", [
    { field: "account", op: "is", value: savings.id },
    { field: "payee", op: "is", value: payee("Broker") },
  ]);
  return { checking, savings };
};

const choose = async (page: Page, name: string) => {
  await page.getByRole("button", { name: /^Accounts shown: /u }).click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${name}`, "u") }).click();
};

const note = (page: Page) => page.getByTestId("scope-note");

const panel = (page: Page) => page.getByRole("region", { name: "Panel" });

test("changing the accounts shown never rewrites a rule's conditions, and asks first when the editor has changes", async ({
  app,
}) => {
  const { page, run } = app;
  const { checking, savings } = await seed(run);
  await page.goto(`${app.url}/rules?account=${checking.id}`);
  await page.getByRole("button", { name: "New rule" }).click();
  const reach = panel(page).getByText("Applies only where account is Checking.");
  await expectVisible(reach);
  await choose(page, "Savings");
  await expectEventually(() => new URL(page.url()).searchParams.get("account"), savings.id);
  await expectVisible(reach);
  await panel(page).getByRole("button", { name: "Pre", exact: true }).click();
  await choose(page, "All off-budget accounts");
  const ask = page.getByRole("alertdialog", { name: "Save your changes?" });
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expectHidden(ask);
  await expectEventually(() => new URL(page.url()).searchParams.get("account"), savings.id);
  await expectVisible(reach);
  await choose(page, "All off-budget accounts");
  await ask.getByRole("button", { name: "Discard changes" }).click();
  await expectEventually(() => new URL(page.url()).searchParams.get("account"), "offbudget");
  await expectHidden(panel(page));
  await expectVisible(note(page).getByText(/^Rules that can act on off-budget accounts/u));
});
