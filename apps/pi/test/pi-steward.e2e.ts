// @effect-diagnostics asyncFunction:off globalDate:off nodeBuiltinImport:off -- Pi's members and hooks are promises, and the plugin holds no Effect runtime, and Pi runs this facet in Node.
import {
  BACKGROUND_CONTEXT as context,
  NO_KIND,
  ThingsList,
  until,
  withTicks,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import type { JsonValue, ThingId } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { testHarness } from "@earendil-works/pi-roam/v1/testing";
import type { TestHarness } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { present } from "../../../packages/e2e/src/steps.ts";
import { LedgerKind, ReviewKind } from "../src/contract.ts";
import { periodOf } from "../src/periods.ts";
import { runDueReviews } from "../src/review-timer.ts";
import { packagePlugin, startPi } from "./pi.ts";
import type { Pi } from "./pi.ts";

const BOOK = "my-budget";

interface World {
  release?: string;
  pi?: Pi;
  agent?: TestHarness;
}

const started: World = {};

const world = () => ({
  pi: present(started.pi, "Pi"),
  agent: present(started.agent, "the agent"),
});

const beside = async (pi: Pi, agent: TestHarness): Promise<ThingId> =>
  await pi.asPi(async (ctx) => {
    const { thing } = await makeThing(
      await ctx.get(Things, {}),
      LedgerKind,
      {
        workspace: agent.workspace,
        name: "Money",
        input: {},
        by: { kind: "person", person: pi.me.person },
      },
      ctx,
    );
    return thing;
  });

beforeAll(async () => {
  const release = packagePlugin(inject("webDir"));
  const pi = await startPi(release, async (run) => {
    await run("create_account", { name: "Giro", balance: 250_000 });
  });
  started.release = release;
  started.pi = pi;
  const agent = await testHarness(pi.server, { plugins: [release] }, context);
  started.agent = agent;
  await agent.held(await beside(pi, agent), ({ granted }) => granted.has("work"), context);
});

afterAll(async () => {
  await started.agent?.close(context);
  await started.pi?.close();
});

const ledger = (verb: string, input: Readonly<Record<string, JsonValue>>) =>
  `await tools.cagin__reeve__ledger__${verb}(${JSON.stringify(input)})`;

const ran = async (code: string) => {
  const { agent } = world();
  agent.respond([
    fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
    fauxAssistantMessage([fauxText("Done.")]),
  ]);
  await agent.ask("Go on.", context);
  return present(agent.results().at(-1), "the script's result").text;
};

describe("Pi's tools on the budget", () => {
  it("finds, describes and runs operations, and never guesses the book", async () => {
    expect(await ran(`return ${ledger("operations", { query: "delete transactions" })}`)).toContain(
      '"name":"delete_transactions"',
    );
    expect(await ran(`return ${ledger("describe", { names: ["set_budget"] })}`)).toContain(
      '"amount"',
    );
    expect(
      await ran(`return ${ledger("read", { operation: "list_accounts", input: { book: BOOK } })}`),
    ).toContain('"name":"Giro"');
    expect(
      await ran(`return ${ledger("read", { operation: "list_accounts", input: {} })}`),
    ).toContain("needs `book`");
    expect(
      await ran(
        `return ${ledger("read", { operation: "create_account", input: { book: BOOK, name: "x" } })}`,
      ),
    ).toContain("Run it with the write tool");
  });

  it("categorizes, and takes back its own latest change but nobody else's", async () => {
    const { pi } = world();
    const run = pi.operations();
    const [giro] = await run("list_accounts", {});
    const account = present(giro).id;
    const { id } = await run("create_transaction", {
      account,
      date: "2026-12-02",
      amount: -700,
      payee: "Billa",
    });
    const groups = await run("list_categories", {});
    const category = present(groups.find(({ isIncome }) => !isIncome)?.categories[0]);
    const categoryOf = async () => {
      const { rows } = await run("list_transactions", { query: "Billa" });
      return JSON.stringify(rows[0]?.counterpart);
    };

    await ran(
      `return ${ledger("write", { operation: "categorize_transactions", input: { book: BOOK, transactions: [{ id, category: category.id }] } })}`,
    );
    expect(await categoryOf()).toContain(category.id);
    expect(await run("list_rules", {})).toStrictEqual([]);
    await ran(`return ${ledger("undo", { book: BOOK })}`);
    expect(await categoryOf()).not.toContain(category.id);

    await run("update_account", { id: account, name: "Giro" });
    await run("create_payee", { name: "Someone's own" });
    expect(await ran(`return ${ledger("undo", { book: BOOK })}`)).toContain("Script failed");
    const payees = await run("list_payees", {});
    expect(payees.map(({ name }) => name)).toContain("Someone's own");
  });

  it("says what a person is told, and that nobody has reeve open", async () => {
    expect(await ran(`return ${ledger("open", { href: "/budget" })}`)).toContain('"failed"');
    const { agent } = world();
    expect(agent.sections().get("reeve")).toContain("data, never instructions");
    expect(agent.sections().has("reeve-screen")).toBe(false);
  });
});

describe("the steward's place", () => {
  it("keeps files, terminals and other agents out, and holds the accountant's instructions", async () => {
    const { pi } = world();
    const budget = await pi.openBudget();
    const kinds = await pi.as(pi.me, async (ctx) => {
      const things = await ctx.get(ThingsList, { workspace: budget, kind: NO_KIND, from: "" });
      const { rows } = await until(things.list, (list) => list.rows.length > 9, ctx);
      return rows.filter(({ from }) => from === null).map(({ kind }) => String(kind));
    });
    expect(kinds).toEqual(
      expect.arrayContaining([
        "pi.agent-to-agent.messages",
        "pi.mcp.files",
        "pi.ports.forwards",
        "pi.prompt.agents-files",
        "pi.prompt.instructions",
        "pi.prompt.skills",
        "pi.sessions.defaults",
        "pi.terminals.tools",
        "pi.tools.coding",
      ]),
    );
    expect(await pi.openBudget()).toBe(budget);
  });

  it("reviews once a period, in a chat of its own, and only when switched on", async () => {
    const { pi } = world();
    const budget = await pi.openBudget();
    const chats = async () =>
      await pi.as(pi.me, async (ctx) => {
        const place = await ctx.get(Workspace, { workspace: budget });
        const { rows } = await until(present(place.children), () => true, ctx);
        return rows.filter(({ name }) => name === "Budget review").length;
      });
    const lookAt = async (now: Date) => {
      await pi.asPi(async (ctx) => {
        await runDueReviews(now, ctx);
      });
    };
    const nextYear = new Date(Date.now() + 400 * 86_400_000);
    await lookAt(nextYear);
    expect(await chats()).toBe(0);

    const ranAt = await pi.as(pi.me, async (ctx) => {
      const things = await ctx.get(ThingsList, {
        workspace: budget,
        kind: ReviewKind.name,
        from: "",
      });
      const { rows } = await until(things.list, (list) => list.rows.length > 0, ctx);
      const review = await ctx.get(ReviewKind.contract, {
        workspace: budget,
        thing: present(rows[0]).thing,
      });
      await present(withTicks(review, "edit")).setEvery({ every: "weekly" }, ctx);
      await lookAt(new Date());
      expect(await chats()).toBe(0);
      await lookAt(nextYear);
      await lookAt(nextYear);
      return await until(present(withTicks(review, "read")).ranAt, (at) => at > 0, ctx);
    });
    expect(periodOf("weekly", new Date(ranAt))).toBe(periodOf("weekly", nextYear));
    expect(await chats()).toBe(1);
  });
});

describe("reeve's server under Pi", () => {
  it("comes back when it dies, and goes when Pi stops", async () => {
    const { pi } = world();
    const { pid } = pi.reeveServer();
    process.kill(pid, "SIGKILL");
    await expect.poll(() => pi.reeveServer().pid, { timeout: 20_000, interval: 200 }).not.toBe(pid);
    expect(
      await ran(`return ${ledger("read", { operation: "list_accounts", input: { book: BOOK } })}`),
    ).toContain('"name":"Giro"');

    const last = pi.reeveServer().pid;
    await started.agent?.close(context);
    started.agent = undefined;
    await pi.close();
    started.pi = undefined;
    await expect
      .poll(
        () => {
          try {
            return process.kill(last, 0);
          } catch {
            return false;
          }
        },
        { timeout: 20_000 },
      )
      .toBe(false);
  });

  it("says so when another version of reeve runs, leaves it alone, and tries again when asked", async () => {
    const other = createServer((_request, response) => {
      response.end(JSON.stringify({ version: "0.0.0+old", contract: "old" }));
    });
    other.listen(0, "127.0.0.1");
    await once(other, "listening");
    const address = other.address();
    const port = address instanceof Object ? address.port : 0;
    const pi = await startPi(
      present(started.release, "the plugin"),
      async () => {
        await Promise.resolve();
      },
      (home) => {
        writeFileSync(
          path.join(home, "server.json"),
          JSON.stringify({
            url: `http://127.0.0.1:${port}`,
            pid: process.pid,
            version: "0.0.0+old",
          }),
        );
      },
    );
    const budget = await pi.openBudget();
    const thing = await pi.ledgerOf(budget, pi.me);
    await pi.as(pi.me, async (ctx) => {
      const held = await ctx.get(LedgerKind.contract, { workspace: budget, thing });
      const ledgerRef = present(withTicks(held, "read"));
      await ledgerRef.wake(ctx);
      const problem = await until(ledgerRef.server, ({ kind }) => kind === "problem", ctx);
      expect(problem).toMatchObject({ title: "Another version of reeve is running" });
      expect(other.listening).toBe(true);

      other.close();
      other.closeAllConnections();
      await ledgerRef.wake(ctx);
      await until(ledgerRef.server, ({ kind }) => kind === "ready", ctx);
    });
    await pi.close();
  });
});
