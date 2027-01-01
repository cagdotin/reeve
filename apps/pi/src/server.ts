// @effect-diagnostics asyncFunction:off globalDate:off -- Pi's members and hooks are promises, and the plugin holds no Effect runtime.
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import type { Caller, SessionId } from "@earendil-works/pi-roam/v1";
import {
  Http,
  serveRequestTypes,
  thingServer,
  workspaceServer,
} from "@earendil-works/pi-roam/v1/server";
import { AgentCalls } from "./agent-calls.ts";
import { callAsPerson } from "./call.ts";
import { Budget, LedgerKind, ReeveApp, ReeveApproval } from "./contract.ts";
import { resolver } from "./operations.ts";
import { forgetPlace, servePlace } from "./place.ts";
import { OpenPages, servePages } from "./pages.ts";
import { reevePlugin } from "./plugin.ts";
import { serveReviewTimer } from "./review-timer.ts";
import { serveReviews } from "./reviews.ts";
import { Reeve, serveReeve } from "./reeve.ts";
import { readCatalog, webFile, WEB_PATH, webScript } from "./release.ts";
import { stewardsThings } from "./stewards-things.ts";
import { Transfers } from "./transfers.ts";

const agentsOf = (caller: Caller): SessionId => {
  if (caller.kind !== "agent") {
    throw new Error("cagin.reeve: only a session's agents work on the budget");
  }
  return caller.session;
};

export default defineFacet((host, facet) => {
  const catalog = readCatalog();
  const resolve = resolver(catalog.operations);
  const script = webScript(catalog);

  serveReeve(host);
  servePlace(host);
  servePages(host);
  serveReviews(host, () => new Date());
  serveReviewTimer(host);
  serveRequestTypes(facet, [ReeveApproval]);
  contribute(host, reevePlugin.id("web-files"), (self) => {
    const file = webFile(catalog);
    self.contribute(Http, {
      scripts: [`${WEB_PATH}/`],
      routes: {
        [`GET ${WEB_PATH}/*`]: {
          public: true,
          handler: async (request) => await file(request.params["*"] ?? ""),
        },
      },
    });
  });
  workspaceServer(host, Budget, {
    making: async ({ parent }, ctx) => ({
      private: true,
      opensWith: { kind: "app", app: ReeveApp },
      things: await stewardsThings(parent, ctx),
    }),
    deleted: forgetPlace,
  });
  thingServer(host, LedgerKind, {
    implement: ({ granted, caller, thing, self }) => {
      const reeve = self.get(Reeve, {});
      const transfers = new Transfers();
      const pages = self.get(OpenPages, {});
      const calls = new AgentCalls(catalog, reeve);
      return {
        server: () => reeve.status,
        web: () => self.derive([], () => script),
        changed: () => reeve.changed,
        screens: async (ctx) => await pages.told({ ledger: thing, session: agentsOf(caller) }, ctx),
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        operations: async ({ query }) => calls.find(query),
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        describe: async ({ names }) => calls.describe(names),
        run: async ({ operation, input, tool, approved }, ctx) => ({
          result: await calls.run(
            operation,
            input,
            { tool, approved, session: agentsOf(caller) },
            ctx,
          ),
        }),
        preview: async ({ operation, input }, ctx) =>
          await calls.preview(operation, input, agentsOf(caller), ctx),
        undo: async ({ book }, ctx) => ({ result: await calls.undo(book, agentsOf(caller), ctx) }),
        show: async (asked, ctx) =>
          await pages.show({ ledger: thing, session: agentsOf(caller), ...asked }, ctx),
        wake: async (ctx) => await reeve.wake(ctx),
        startAgain: async (ctx) => await reeve.startAgain(ctx),
        call: async (args, ctx) =>
          await callAsPerson(
            args,
            { reeve, resolve, transfers, holds: (right) => granted.has(right) },
            ctx,
          ),
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        upload: async ({ id, piece }) => {
          transfers.add(id, piece);
          return null;
        },
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        rest: async ({ id }) => transfers.next(id),
      };
    },
  });
});
