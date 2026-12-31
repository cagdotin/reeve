// @effect-diagnostics asyncFunction:off globalFetch:off -- Vitest test bodies drive Playwright, whose browser API is Promise-only, and the page under test calls the browser's own fetch.
import { NodeHttpServer } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- NodeHttpServer takes the Node server the other website listens on.
import { createServer } from "node:http";
import { expect } from "vitest";
import { expectVisible, test } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";

const OtherWebsite = HttpRouter.serve(
  HttpRouter.add("GET", "/", HttpServerResponse.html("<title>Another website</title>")),
  { disableLogger: true, disableListenLog: true },
).pipe(Layer.provideMerge(NodeHttpServer.layer(createServer, { host: "127.0.0.1", port: 0 })));

const onAnotherWebsite = (app: App, visit: () => Promise<void>) =>
  Effect.runPromise(
    Effect.gen(function* visitOtherWebsite() {
      const { address } = yield* HttpServer.HttpServer;
      yield* Effect.promise(async () => {
        await app.page.goto(HttpServer.formatAddress(address));
        await visit();
      });
    }).pipe(Effect.provide(OtherWebsite), Effect.scoped),
  );

const payees = async ({ run }: App) => {
  const listed = await run("list_payees", {});
  return listed.map((payee) => payee.name);
};

test("a page on another website can neither change a book nor load anything of reeve", async ({
  app,
}) => {
  const { page, run, url } = app;
  await run("create_payee", { name: "Grocer" });
  await run("create_payee", { name: "Bakery" });
  await run("create_payee", { name: "Landlord" });
  await onAnotherWebsite(app, async () => {
    const undo = `${url}/api/books/~/undo`;
    const refusedForm = page.waitForResponse(undo);
    await page.evaluate((action) => {
      const frame = Object.assign(document.createElement("iframe"), { name: "answer" });
      const form = Object.assign(document.createElement("form"), {
        action,
        method: "POST",
        target: "answer",
      });
      document.body.append(frame, form);
      form.submit();
    }, undo);
    const answer = await refusedForm;
    expect(answer.status()).toBe(403);
    await page.evaluate((to) => fetch(to, { method: "POST", mode: "no-cors" }), undo);
    expect(await payees(app)).toEqual(expect.arrayContaining(["Grocer", "Bakery", "Landlord"]));

    const loaded = await page.evaluate(async (src) => {
      const image = Object.assign(new Image(), { src });
      try {
        await image.decode();
        return true;
      } catch {
        return false;
      }
    }, `${url}/favicon.svg`);
    expect(loaded).toBe(false);
  });
});

test("a link on another website still opens the app", async ({ app }) => {
  const { page, url } = app;
  await onAnotherWebsite(app, async () => {
    await page.evaluate((href) => {
      const link = Object.assign(document.createElement("a"), { href, textContent: "reeve" });
      document.body.append(link);
    }, `${url}/accounts`);
    await page.getByRole("link", { name: "reeve" }).click();
    await expectVisible(page.getByRole("navigation", { name: "Pages" }));
    await expectVisible(page.getByRole("contentinfo").getByRole("button", { name: /^Live/u }));
  });
});
