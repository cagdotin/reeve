// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { Http, thingServer, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import { callAsPerson } from "./call.ts";
import { Budget, LedgerKind, ReeveApp } from "./contract.ts";
import { resolver } from "./operations.ts";
import { forgetPlace, servePlace } from "./place.ts";
import { reevePlugin } from "./plugin.ts";
import { Reeve, serveReeve } from "./reeve.ts";
import { readCatalog, webFile, WEB_PATH, webScript } from "./release.ts";
import { Transfers } from "./transfers.ts";

export default defineFacet((host) => {
  const catalog = readCatalog();
  const resolve = resolver(catalog.operations);
  const script = webScript(catalog);

  serveReeve(host);
  servePlace(host);
  contribute(host, reevePlugin.id("page"), (self) => {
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
    making: async () => ({
      private: true,
      opensWith: { kind: "app", app: ReeveApp },
      things: [{ kind: LedgerKind, name: "Money", input: {}, fixed: true }],
    }),
    deleted: forgetPlace,
  });
  thingServer(host, LedgerKind, {
    implement: ({ granted, self }) => {
      const reeve = self.get(Reeve, {});
      const transfers = new Transfers();
      return {
        server: () => reeve.status,
        web: () => self.derive([], () => script),
        changed: () => reeve.changed,
        wake: async (ctx) => await reeve.wake(ctx),
        call: async (args, ctx) =>
          await callAsPerson(
            args,
            { reeve, resolve, transfers, holds: (right) => granted.has(right) },
            ctx,
          ),
        upload: async ({ id, piece }) => {
          transfers.add(id, piece);
          return null;
        },
        rest: async ({ id }) => transfers.next(id),
      };
    },
  });
});
