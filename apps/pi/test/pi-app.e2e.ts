// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
  BACKGROUND_CONTEXT as context,
  sessionOf,
  withTicks,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, person, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import type { Browser, Locator } from "playwright-core";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { present } from "../../../packages/e2e/src/steps.ts";
import { LedgerKind } from "../src/contract.ts";
import { launchBrowser, openPage, packagePlugin, startPi } from "./pi.ts";
import type { Pi } from "./pi.ts";

const BOOK = "my-budget";

const poll = { timeout: 20_000 };

const expectVisible = async (locator: Locator) => {
  await expect.poll(() => locator.first().isVisible(), poll).toBe(true);
};

const expectGone = async (locator: Locator) => {
  await expect.poll(() => locator.count(), poll).toBe(0);
};

interface World {
  pi?: Pi;
  browser?: Browser;
}

const started: World = {};

const world = () => ({
  pi: present(started.pi, "Pi"),
  browser: present(started.browser, "the browser"),
});

beforeAll(async () => {
  started.pi = await startPi(packagePlugin(inject("webDir")), async (run) => {
    const giro = await run("create_account", { name: "Giro", balance: 250_000 });
    await run("create_transaction", {
      account: giro.id,
      date: "2026-12-01",
      amount: -500,
      payee: "Doubled charge",
    });
  });
  started.browser = await launchBrowser();
});

afterAll(async () => {
  await started.browser?.close();
  await started.pi?.close();
});

const script = (code: string) => callAnswer("codemode", { code });

const tool = (verb: string) => `tools.cagin__reeve__ledger__${verb}`;

const chatIn = async (
  pi: Pi,
  budget: WorkspaceId,
  answers: readonly ReturnType<typeof script>[],
): Promise<SessionId> => {
  const provider = await testModelProvider(
    pi.server,
    { workspace: budget, by: pi.me, script: [...answers, "Done."] },
    context,
  );
  const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
  return await pi.asPi(async (ctx) => {
    const things = await ctx.get(Things, {});
    const { workspace } = await makeWorkspace(
      things,
      SessionWorkspace,
      {
        workspace: budget,
        name: "Errands",
        input: { model },
        by: { kind: "person", person: pi.me.person },
      },
      ctx,
    );
    return sessionOf(workspace);
  });
};

describe("reeve in Pi Roam", () => {
  it("opens from Home, follows changes, and keeps its place", async () => {
    const { pi, browser } = world();
    const page = await openPage(browser, pi, pi.me);
    await page.goto(pi.origin);
    const tile = page.getByText("reeve", { exact: true });
    await tile.click();
    await page.getByRole("link", { name: "Accounts" }).first().click();
    await expectVisible(page.getByText("Starting Balance"));
    expect(page.url()).toContain("/-/accounts/all");

    const run = pi.operations();
    const [account] = await run("list_accounts", {});
    await run("create_transaction", {
      account: present(account).id,
      date: "2026-12-30",
      amount: -1234,
      payee: "Written elsewhere",
    });
    const written = page.getByText("Written elsewhere").first();
    await expectVisible(written);

    await page.reload();
    await expectVisible(written);
    await page.goBack();
    await expect.poll(() => page.url(), poll).not.toContain("/-/accounts/all");
    await expectGone(page.getByText("Written elsewhere"));
    await page.goForward();
    await expectVisible(written);

    await written.evaluate((row) => {
      if (row instanceof HTMLElement) {
        row.dataset.kept = "";
      }
    });
    await page.getByRole("link", { name: "Home" }).first().click();
    await tile.click();
    await expectVisible(page.locator("[data-kept]"));
    await page.close();
  });

  it("lets Pi act beside it: a person approves a delete, and a page opens on their screen", async () => {
    const { pi, browser } = world();
    const budget = await pi.openBudget();
    const session = await chatIn(pi, budget, [
      script(
        `const book = "${BOOK}"; const { result } = await ${tool("read")}({ operation: "list_transactions", input: { book } }); const ids = result.rows.filter((row) => row.payee === "Doubled charge").map((row) => row.transactionId); return await ${tool("write")}({ operation: "delete_transactions", input: { book, ids } });`,
      ),
      script(`return await ${tool("open")}({ href: "/budget" });`),
    ]);
    const page = await openPage(browser, pi, pi.me);
    await page.goto(`${pi.origin}/at/w/${session}`);
    await page.getByRole("link", { name: "Accounts" }).first().click();
    await expectVisible(page.getByText("Doubled charge"));
    await page
      .getByRole("textbox", { name: /message/iu })
      .first()
      .fill("Delete the doubled charge.");
    await page.keyboard.press("Enter");
    await expectVisible(page.getByText(/Doubled charge · Giro -5\.00/u));
    await page.getByRole("button", { name: "Approve" }).click();
    await expect.poll(() => page.url(), poll).toContain("/-/budget");
    const left = await pi.operations()("list_transactions", { query: "Doubled charge" });
    expect(left.rows).toStrictEqual([]);
    await page.close();
  });

  it("offers a page to someone with unsaved edits instead of opening it", async () => {
    const { pi, browser } = world();
    const budget = await pi.openBudget();
    const session = await chatIn(pi, budget, [
      script(`return await ${tool("open")}({ href: "/budget" });`),
    ]);
    const page = await openPage(browser, pi, pi.me);
    await page.goto(`${pi.origin}/at/w/${session}`);
    await page.getByRole("link", { name: "Accounts" }).first().click();
    await page.getByRole("button", { name: "Add transaction" }).click();
    const notes = page.getByRole("textbox", { name: "Notes" });
    await notes.fill("Half written");
    await page
      .getByRole("textbox", { name: /message/iu })
      .first()
      .fill("Show me the budget.");
    await page.keyboard.press("Enter");
    await expectVisible(page.getByText("You have edits that are not saved"));
    expect(page.url()).toContain("/-/accounts/all");
    expect(await notes.inputValue()).toBe("Half written");

    await page.getByRole("button", { name: "Not now" }).click();
    await expectGone(page.getByText("You have edits that are not saved"));
    expect(await notes.inputValue()).toBe("Half written");
    await page.close();
  });

  it("lets someone with Viewer look, and refuses their change", async () => {
    const { pi, browser } = world();
    const budget = await pi.openBudget();
    const ann = await person(pi.server, { name: "Ann" }, context);
    await pi.as(pi.me, async (ctx) => {
      const share = withTicks(await ctx.get(Workspace, { workspace: budget }), "share");
      await present(share).setRole(
        { party: { kind: "person", person: ann.person }, role: "viewer" },
        ctx,
      );
    });
    const ledger = await pi.ledgerOf(budget, ann);
    const answer = await pi.as(ann, async (ctx) => {
      const ref = await ctx.get(LedgerKind.contract, { workspace: budget, thing: ledger });
      return await present(withTicks(ref, "read")).call(
        {
          method: "POST",
          path: `/api/books/${BOOK}/accounts`,
          type: "application/json",
          body: new TextEncoder().encode(JSON.stringify({ name: "Ann's" })),
          upload: null,
        },
        ctx,
      );
    });
    expect(answer.status).toBe(400);
    expect(new TextDecoder().decode(answer.body)).toContain("not change it");
    const accounts = await pi.operations()("list_accounts", {});
    expect(accounts.map(({ name }) => name)).toStrictEqual(["Giro"]);

    const page = await openPage(browser, pi, ann);
    await page.goto(`${pi.origin}/at/w/${budget}`);
    await page.getByRole("link", { name: "Accounts" }).first().click();
    await expectVisible(page.getByText("Starting Balance"));
    await page.close();
  });
});
