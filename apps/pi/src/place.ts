// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import {
  allow,
  constant,
  deny,
  forbidden,
  method,
  nullable,
  obj,
  str,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { Ctx, FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { callerKey, makeWorkspace, OwnerAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { Budget, BudgetDoor } from "./contract.ts";
import { messages } from "./messages.ts";
import { reevePlugin } from "./plugin.ts";

const THE_ONE = "budget";

const Places = reevePlugin.table("places", {
  version: 1,
  columns: { name: str(), workspace: WorkspaceId },
  key: ["name"],
});

const Place = obj({ workspace: WorkspaceId });

const BudgetPlace = reevePlugin.local("place", {
  version: 1,
  params: {},
  members: {
    of: method(undefined, nullable(WorkspaceId)),
    keep: method(Place),
    forget: method(Place),
  },
});

const refused = (key: "notYours" | "archived") =>
  forbidden(`cagin.reeve: ${key}`, { message: messages.message(key) });

const make = async (ctx: Ctx<PiRoamPrincipal>) => {
  const { principal } = ctx;
  if (principal?.kind !== "person") {
    throw refused("notYours");
  }
  const access = await ctx.get(OwnerAccess, { callerKey: callerKey(principal) });
  if (!access.owner.value) {
    throw refused("notYours");
  }
  const things = await ctx.get(Things, {});
  const { workspace } = await makeWorkspace(
    things,
    Budget,
    {
      workspace: await things.pi({}, ctx),
      name: "Budget",
      input: {},
      by: { kind: "person", person: principal.person },
    },
    ctx,
  );
  const place = await ctx.get(BudgetPlace, {});
  await place.keep({ workspace }, ctx);
  return { workspace };
};

const open = async (ctx: Ctx<PiRoamPrincipal>) => {
  const place = await ctx.get(BudgetPlace, {});
  const workspace = await place.of(ctx);
  if (workspace === null) {
    return await make(ctx);
  }
  const things = await ctx.get(Things, {});
  const answer =
    ctx.principal === undefined
      ? null
      : await things.answerOf(
          { workspace, thing: workspace, callerKey: callerKey(ctx.principal) },
          ctx,
        );
  if (answer !== null) {
    return { workspace };
  }
  const [archived] = await things.archivedOf({ workspaces: [workspace] }, ctx);
  throw refused(archived === undefined ? "notYours" : "archived");
};

const openAfter = async (before: Promise<unknown>, ctx: Ctx<PiRoamPrincipal>) => {
  await Promise.allSettled([before]);
  return await open(ctx);
};

export const servePlace = (host: FacetHost<PiRoamPrincipal>) => {
  host.serve(BudgetPlace, (_params, self) => {
    const places = self.table(Places);
    return {
      of: async (ctx) =>
        await self.tx(async (tx) => {
          const kept = await tx.get(places, { name: THE_ONE });
          return kept?.workspace ?? null;
        }, ctx),
      keep: async ({ workspace }, ctx) =>
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        await self.tx(async (tx) => {
          tx.put(places, { name: THE_ONE, workspace });
          return null;
        }, ctx),
      forget: async ({ workspace }, ctx) =>
        await self.tx(async (tx) => {
          const kept = await tx.get(places, { name: THE_ONE });
          if (kept?.workspace === workspace) {
            tx.delete(places, { name: THE_ONE });
          }
          return null;
        }, ctx),
    };
  });
  host.serve(
    BudgetDoor,
    (_params, _principal, _admitted) => {
      let latest: Promise<unknown> = Promise.resolve();
      return {
        open: async (ctx) => {
          const mine = openAfter(latest, ctx);
          latest = mine;
          return await mine;
        },
      };
    },
    {
      admit: (_params, principal) =>
        constant(principal.kind === "person" ? allow({}) : deny("cagin.reeve: people only")),
    },
  );
};

export const forgetPlace = async (workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) => {
  const place = await ctx.get(BudgetPlace, {});
  await place.forget({ workspace }, ctx);
};
