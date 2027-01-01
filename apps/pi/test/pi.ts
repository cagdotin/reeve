// @effect-diagnostics asyncFunction:off nodeBuiltinImport:off -- Pi's members and hooks are promises, and Pi runs this facet in Node.
import {
  BACKGROUND_CONTEXT as context,
  idOf,
  SIGN_IN_STORAGE,
  ThingsList,
  until,
} from "@earendil-works/pi-roam/v1";
import type { Ctx, PiRoamPrincipal, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, TEST_MODEL_PROVIDER, testServer } from "@earendil-works/pi-roam/v1/testing";
import type { PagePerson } from "@earendil-works/pi-roam/v1/testing";
import { NodeServices } from "@effect/platform-node";
import { createOperations } from "@reeve/contract/operations";
import type { Operations } from "@reeve/contract/operations";
import { Effect, Schema } from "effect";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";
import { browserPath } from "../../../packages/e2e/src/browser.ts";
import { present } from "../../../packages/e2e/src/steps.ts";
import { BudgetDoor, LedgerKind } from "../src/contract.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");

const scratch = (name: string) => mkdtempSync(path.join(tmpdir(), `reeve-pi-${name}-`));

export const packagePlugin = (siteDir: string) => {
  const release = path.join(scratch("release"), "reeve-app");
  const { status, stdout, stderr } = spawnSync("node", ["scripts/package-pi.ts"], {
    cwd: ROOT,
    encoding: "utf-8",
    env: { ...process.env, REEVE_PI_RELEASE_DIR: release, REEVE_PI_SITE_DIR: siteDir },
  });
  if (status !== 0) {
    throw new Error(`pnpm package:pi failed:\n${stdout}${stderr}`);
  }
  return release;
};

const ServerJson = Schema.fromJsonString(Schema.Struct({ url: Schema.String, pid: Schema.Int }));

const decodeServerJson = Schema.decodeUnknownSync(ServerJson);

const serverOf = (home: string) =>
  decodeServerJson(readFileSync(path.join(home, "server.json"), "utf-8"));

type Seed = (run: Operations["run"]) => Promise<void>;

const decodeListening = Schema.decodeUnknownSync(Schema.Struct({ listening: Schema.String }));

export const startReeve = async (release: string, home: string) => {
  const child = spawn(process.execPath, [path.join(release, "reeve/server.mjs")], {
    env: { ...process.env, REEVE_HOME: home, REEVE_PORT: "0" },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const told: unknown[] = await once(child, "message");
  return {
    run: createOperations(decodeListening(told[0]).listening).run,
    stop: async () => {
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      await exited;
    },
  };
};

export const startPi = async (release: string, seed: Seed, prepare?: (home: string) => void) => {
  const home = scratch("home");
  const first = await startReeve(release, home);
  await seed(first.run);
  await first.stop();
  prepare?.(home);
  process.env.REEVE_HOME = home;
  const server = await testServer({ plugins: [release, TEST_MODEL_PROVIDER] }, context);
  const me = await owner(server, context);

  const as = async <T>(who: PagePerson, run: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => {
    const client = await server.client(who, context);
    return await client.root(run, context);
  };
  const asPi = async <T>(run: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
    await server.host.root(run, context);

  const openBudget = async () =>
    await as(me, async (ctx) => {
      const door = await ctx.get(BudgetDoor, {});
      const { workspace } = await door.open(ctx);
      return workspace;
    });
  const ledgerOf = async (budget: WorkspaceId, who: PagePerson) =>
    await as(who, async (ctx) => {
      const things = await ctx.get(ThingsList, {
        workspace: budget,
        kind: LedgerKind.name,
        from: "",
      });
      const { rows } = await until(things.list, (list) => list.rows.length > 0, ctx);
      return present(idOf(LedgerKind, present(rows[0], "the ledger")), "the ledger's id");
    });

  return {
    server,
    home,
    me,
    as,
    asPi,
    openBudget,
    ledgerOf,
    origin: `http://127.0.0.1:${server.port}`,
    reeveServer: () => serverOf(home),
    operations: () => createOperations(serverOf(home).url).run,
    signIn: async ({ person, name }: PagePerson) =>
      await asPi(async (ctx) => {
        const signIns = await ctx.get(SignIns, {});
        const { token } = await signIns.issue(
          { person, name, provider: "test", subject: person, label: "test", kind: "browser" },
          ctx,
        );
        return token;
      }),
    close: async () => {
      await server.close(context);
      rmSync(home, { recursive: true, force: true });
    },
  };
};

export type Pi = Awaited<ReturnType<typeof startPi>>;

const LAPTOP = { width: 1440, height: 900 };

export const openPage = async (browser: Browser, pi: Pi, who: PagePerson) => {
  const opened = await browser.newContext({ viewport: LAPTOP, reducedMotion: "reduce" });
  opened.setDefaultTimeout(20_000);
  await opened.addInitScript(
    ([key, token]) => {
      localStorage.setItem(key, token);
    },
    [SIGN_IN_STORAGE, await pi.signIn(who)] as const,
  );
  return await opened.newPage();
};

export const launchBrowser = async () =>
  await chromium.launch({
    executablePath: await Effect.runPromise(browserPath().pipe(Effect.provide(NodeServices.layer))),
  });
