// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
  BACKGROUND_CONTEXT as context,
  Request,
  RequestInbox,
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
    await page.getByTitle("Home", { exact: true }).click();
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

  it("lets only a person answer, and does not run what changed since they were asked", async () => {
    const { pi, browser } = world();
    const run = pi.operations();
    const [giro] = await run("list_accounts", {});
    const spend = async (date: string) =>
      await run("create_transaction", {
        account: present(giro).id,
        date,
        amount: -900,
        payee: "Kiosk",
      });
    const kiosks = async () => {
      const { rows } = await run("list_transactions", { query: "Kiosk" });
      return rows.length;
    };
    await spend("2026-12-03");
    const budget = await pi.openBudget();
    const applies = script(
      `return await ${tool("write")}({ operation: "apply_rules", input: { book: "${BOOK}", actions: [{ op: "delete-transaction" }], conditions: [{ field: "amount", op: "is", value: -900 }] } });`,
    );
    const session = await chatIn(pi, budget, [applies]);
    const page = await openPage(browser, pi, pi.me);
    await page.goto(`${pi.origin}/at/w/${session}`);
    await page
      .getByRole("textbox", { name: /message/iu })
      .first()
      .fill("Tidy the kiosk.");
    await page.keyboard.press("Enter");
    await expectVisible(page.getByText("On 1 transaction:"));
    await expectVisible(page.getByText(/In the book/u));

    const request = await pi.as(pi.me, async (ctx) => {
      const inbox = await ctx.get(RequestInbox, {});
      const { rows } = await inbox.actionablePage({ limit: 10 }, ctx);
      return present(rows[0]).request;
    });
    for (const agents of [sessionOf(session), sessionOf(budget)]) {
      // oxlint-disable-next-line no-await-in-loop -- each agent tries after the other.
      await expect(
        pi.server.host.root(
          async (ctx) => {
            const asked = await ctx.get(Request, { request });
            await present(asked.answer)({ answer: { allow: true } }, ctx);
          },
          context,
          { principal: { kind: "worker", session: agents } },
        ),
      ).rejects.toThrow("the request is not given to this caller");
    }
    expect(await kiosks()).toBe(1);

    await spend("2026-12-04");
    await page.getByRole("button", { name: "Approve" }).click();
    await expectVisible(page.getByText("1 failed"));
    expect(await kiosks()).toBe(2);
    await page.close();
  });

  it("reads the page in a chat of its own, marks a row, and fills in a form without saving", async () => {
    const { pi, browser } = world();
    const budget = await pi.openBudget();
    const page = await openPage(browser, pi, pi.me);
    await page.goto(`${pi.origin}/at/w/${budget}`);
    await expectVisible(page.getByText("Net worth"));
    const run = pi.operations();
    const [giro] = await run("list_accounts", {});
    const bakery = await run("create_transaction", {
      account: present(giro).id,
      date: "2026-12-05",
      amount: -4321,
      payee: "Bakery",
    });
    const fills = (fields: string, form = "") =>
      `${tool("fill_in")}({ ${form} fields: ${fields} })`;
    await testModelProvider(
      pi.server,
      {
        workspace: budget,
        by: pi.me,
        script: [
          script(
            `const { pages } = await ${tool("on_screen")}({}); const home = await ${tool("look")}({}); await ${tool("open")}({ href: "/accounts/all" }); let screen = ""; for (let tries = 0; tries < 100 && !screen.includes("Bakery"); tries += 1) { ({ screen } = await ${tool("look")}({})); } const ref = /\\[(r\\d+)\\] row: [^\\n]*Bakery[^\\n]*43\\.21/u.exec(screen)?.[1]; const pointed = await ${tool("point")}({ ref }); const gone = await ${tool("point")}({ ref: "r999999" }); const notes = JSON.stringify({ pages: pages.length, home: home.screen, screen, pointed, gone }); await ${tool("write")}({ operation: "update_transactions", input: { book: "${BOOK}", ids: ["${bakery.id}"], notes } });`,
          ),
          script(
            `const a = await ${fills('[{ field: "Account", value: "Giro" }, { field: "Payee", value: "Florist" }, { field: "Payment", value: "12.50" }]', 'form: "new",')}; const b = await ${fills('[{ field: "Notes", value: "Roses" }]')}; const c = await ${fills('[{ field: "Search transactions", value: "x" }]')}; await ${tool("write")}({ operation: "update_transactions", input: { book: "${BOOK}", ids: ["${bakery.id}"], notes: JSON.stringify([a, b, c]) } });`,
          ),
          "Done.",
        ],
      },
      context,
    );
    const noted = async () => {
      const { rows } = await run("list_transactions", { query: "Bakery" });
      return rows[0]?.notes ?? "";
    };
    await page
      .getByRole("textbox", { name: /message|want to do/iu })
      .first()
      .fill("What is on this page?");
    await page.keyboard.press("Enter");
    await expectVisible(page.locator("[data-pointed]", { hasText: "Bakery" }));
    await expect.poll(noted, poll).toContain("That ref is stale");
    expect(await noted()).toMatch(/row: Net worth · 2,4\d\d\.\d\d.*chart/su);
    const payee = page.getByRole("combobox", { name: "Payee" });
    await expect.poll(async () => await payee.inputValue(), poll).toBe("Florist");
    await expect.poll(noted, poll).toContain("may save by itself");
    expect(await noted()).not.toMatch(/Florist|Roses/u);
    expect(await page.getByRole("textbox", { name: "Notes" }).last().inputValue()).toBe("Roses");
    await expectVisible(page.getByText("Done."));
    expect(await page.getByRole("textbox", { name: "Payment" }).inputValue()).toBe("12.50");
    const saved = await run("list_transactions", { query: "Florist" });
    expect(saved.rows.filter((row) => row.payee === "Florist")).toStrictEqual([]);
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
