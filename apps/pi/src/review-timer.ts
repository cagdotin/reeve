// @effect-diagnostics asyncFunction:off globalDate:off -- Pi's members and hooks are promises, and the plugin holds no Effect runtime.
import { contribute, reportError, sessionOf, sleep } from "@earendil-works/pi-roam/v1";
import type { Ctx, FacetHost, PiRoamPrincipal, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { callerKey, makeWorkspace, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { periodOf } from "./periods.ts";
import { reevePlugin } from "./plugin.ts";
import { ReviewStore } from "./reviews.ts";
import type { Review } from "./reviews.ts";
import { REVIEW_REQUESTS } from "./steward.ts";

const CHECK_EVERY_MS = 600_000;

const SCHEDULED = ["weekly", "monthly"] as const;

const MOST_REVIEWS = 100;

const AUTHOR = { kind: "plugin", plugin: reevePlugin.name, name: "reeve" } as const;

const sessionFor = async (
  { review, budget, person, session }: Review,
  ctx: Ctx<PiRoamPrincipal>,
): Promise<WorkspaceId | undefined> => {
  if (person === undefined) {
    return undefined;
  }
  const things = await ctx.get(Things, {});
  const key = callerKey({ kind: "person", person, name: "" });
  if (
    session !== undefined &&
    (await things.answerOf({ workspace: session, thing: session, callerKey: key }, ctx)) !== null
  ) {
    return session;
  }
  const made = await makeWorkspace(
    things,
    SessionWorkspace,
    { workspace: budget, name: "Budget review", input: {}, by: { kind: "person", person } },
    ctx,
  );
  const store = await ctx.get(ReviewStore, {});
  await store.settle({ review, session: made.workspace }, ctx);
  return made.workspace;
};

interface Due {
  readonly every: (typeof SCHEDULED)[number];
  readonly period: string;
  readonly row: Review;
}

const runReview = async ({ every, period, row }: Due, now: Date, ctx: Ctx<PiRoamPrincipal>) => {
  const store = await ctx.get(ReviewStore, {});
  const session = await sessionFor(row, ctx);
  if (session !== undefined) {
    const control = await ctx.get(SessionControl, { session: sessionOf(session) });
    await control.send(
      {
        text: REVIEW_REQUESTS[every],
        author: AUTHOR,
        requestId: `reeve-review-${row.review}-${period}`,
        whenBusy: "followUp",
      },
      ctx,
    );
  }
  await store.ran({ review: row.review, period, ranAt: now.getTime() }, ctx);
};

export const runDueReviews = async (now: Date, ctx: Ctx<PiRoamPrincipal>) => {
  const store = await ctx.get(ReviewStore, {});
  const pages = await Promise.all(
    SCHEDULED.map(async (every) => {
      const period = periodOf(every, now);
      const { items } = await store.rows.that.page({ every }, MOST_REVIEWS, ctx);
      return items.filter((row) => row.period !== period).map((row) => ({ every, period, row }));
    }),
  );
  for (const due of pages.flat()) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- reviews start one after another.
      await runReview(due, now, ctx);
    } catch (error) {
      reportError(`cagin.reeve: the review ${due.row.review} did not start`, error, ctx);
    }
  }
};

export const serveReviewTimer = (host: FacetHost<PiRoamPrincipal>) => {
  contribute(host, reevePlugin.id("review-timer"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.onLive(async (ctx) => {
      while (ctx.abortSignal?.aborted !== true) {
        // oxlint-disable-next-line no-await-in-loop -- one look at the clock follows another.
        await runtime.value.host.root(async (root) => {
          await runDueReviews(new Date(), root);
        }, ctx);
        // oxlint-disable-next-line no-await-in-loop -- one look at the clock follows another.
        await sleep(CHECK_EVERY_MS, ctx);
      }
    });
  });
};
