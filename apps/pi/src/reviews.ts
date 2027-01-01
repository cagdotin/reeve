// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import {
  eq,
  int,
  method,
  nullable,
  obj,
  opt,
  PersonId,
  queries,
  query,
  str,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { FacetHost, PiRoamPrincipal, Static } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Every, ReviewId, ReviewKind } from "./contract.ts";
import { periodOf } from "./periods.ts";
import { reevePlugin } from "./plugin.ts";

const COLUMNS = {
  review: ReviewId,
  budget: WorkspaceId,
  every: str<Every>(),
  period: str(),
  ranAt: int(),
  person: opt(PersonId),
  session: opt(WorkspaceId),
};

const Reviews = reevePlugin.table("reviews", { version: 1, columns: COLUMNS, key: ["review"] });

const ReviewSchema = obj(COLUMNS);

export type Review = Static<typeof ReviewSchema>;

export const ReviewStore = reevePlugin.local("review-store", {
  version: 1,
  params: {},
  members: {
    rows: queries(ReviewSchema, {
      one: obj({ review: ReviewId }),
      that: obj({ every: str<Every>() }),
    }),
    start: method(obj({ review: ReviewId, budget: WorkspaceId })),
    choose: method(
      obj({ review: ReviewId, every: Every, person: nullable(PersonId), period: str() }),
    ),
    settle: method(obj({ review: ReviewId, session: WorkspaceId })),
    ran: method(obj({ review: ReviewId, period: str(), ranAt: int() })),
    forget: method(obj({ review: ReviewId })),
  },
});

const NEVER = 0;

export const serveReviews = (host: FacetHost<PiRoamPrincipal>, now: () => Date) => {
  host.serve(ReviewStore, (_params, self) => {
    const rows = self.table(Reviews);
    return {
      rows: self.queries(
        rows,
        { map: (row) => row },
        {
          one: ({ review }: { review: ReviewId }) =>
            query(Reviews).where((row) => eq(row.review, review)),
          that: ({ every }: { every: Every }) =>
            query(Reviews).where((row) => eq(row.every, every)),
        },
      ),
      start: async ({ review, budget }, ctx) =>
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        await self.tx(async (tx) => {
          tx.put(rows, { review, budget, every: "off", period: "", ranAt: NEVER });
          return null;
        }, ctx),
      choose: async ({ review, every, person, period }, ctx) =>
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        await self.tx(async (tx) => {
          tx.update(rows, { review }, { every, period });
          if (person !== null) {
            tx.update(rows, { review }, { person });
          }
          return null;
        }, ctx),
      settle: async ({ review, session }, ctx) =>
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        await self.tx(async (tx) => {
          tx.update(rows, { review }, { session });
          return null;
        }, ctx),
      ran: async ({ review, period, ranAt }, ctx) =>
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        await self.tx(async (tx) => {
          tx.update(rows, { review }, { period, ranAt });
          return null;
        }, ctx),
      forget: async ({ review }, ctx) =>
        // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
        await self.tx(async (tx) => {
          tx.delete(rows, { review });
          return null;
        }, ctx),
    };
  });
  thingServer(host, ReviewKind, {
    implement: ({ thing, caller, self }) => {
      const store = self.get(ReviewStore, {});
      const row = self.liveQuery(store.rows.one, { review: thing }, { first: 1 });
      return {
        every: () => self.derive([row], ([{ rows }]) => rows[0]?.every ?? "off"),
        ranAt: () => self.derive([row], ([{ rows }]) => rows[0]?.ranAt ?? NEVER),
        setEvery: async ({ every }, ctx) =>
          await store.choose(
            {
              review: thing,
              every,
              period: every === "off" ? "" : periodOf(every, now()),
              person: caller.kind === "person" ? caller.person : null,
            },
            ctx,
          ),
      };
    },
    making: async ({ thing, workspace }, ctx) => {
      const store = await ctx.get(ReviewStore, {});
      await store.start({ review: thing, budget: workspace }, ctx);
    },
    deleted: async (review, ctx) => {
      const store = await ctx.get(ReviewStore, {});
      await store.forget({ review }, ctx);
    },
  });
};
