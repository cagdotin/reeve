import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { book, discovered, pane, scheduleActivity } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { draftOf } from "../draft.ts";
import { schedulePane, ScheduleRequestSchema } from "../request.ts";
import { PostSchedule } from "../services/PostSchedule.ts";
import { SaveDismissed } from "../services/SaveDismissed.ts";
import { SchedulesPageMessage, SchedulesPageNoDeps } from "./SchedulesPage.ts";

const overview = {
  today: "2026-11-02",
  until: "2027-02-01",
  schedules: [scheduleActivity("Rent")],
  noAccount: 0,
  months: [],
};

const page = Story.make(SchedulesPageNoDeps, { route: AppRoute.Schedules() }).pipe(
  Effect.map((story) =>
    story
      .shared(OpenBook, book)
      .loaded("overview", overview)
      .loaded("found", [discovered("adobe")])
      .loaded("dismissed", ["a:gym"])
      .shared(Pane, pane),
  ),
);

describe("the Schedules page", () => {
  it.effect("hides a found one beside those hidden before, and brings all back", () =>
    Effect.gen(function* hides() {
      const story = yield* page;

      story
        .send(SchedulesPageMessage.HidFound({ key: "a:adobe" }))
        .expectExact(SaveDismissed.make({ book: "b1", keys: ["a:gym", "a:adobe"] }))
        .resolve(SaveDismissed, Component.noop)
        .send(SchedulesPageMessage.ClickedRestore())
        .expectExact(SaveDismissed.make({ book: "b1", keys: [] }))
        .resolve(SaveDismissed, Component.noop);
    }),
  );

  it.effect("makes a schedule of a found one in the pane, and closes the list", () =>
    Effect.gen(function* picks() {
      const story = yield* page;
      const found = discovered("adobe");

      story.send(SchedulesPageMessage.ClickedReview());
      assert.isTrue(story.model.reviewing);
      story
        .send(SchedulesPageMessage.PickedFound({ found }))
        .sent(Pane, schedulePane.open(ScheduleRequestSchema.Creating({ draft: draftOf(found) })));
      assert.isFalse(story.model.reviewing);
    }),
  );

  it.effect("a check replaces the search and the filters, and clears on a second click", () =>
    Effect.gen(function* checks() {
      const story = yield* page;
      const filters = { status: ["missed"] };

      story
        .send(SchedulesPageMessage.UpdatedQuery({ query: "x" }))
        .send(SchedulesPageMessage.ClickedCheck({ filters }));
      assert.deepStrictEqual([story.model.query, story.model.filters], ["", filters]);
      story.send(SchedulesPageMessage.ClickedCheck({ filters }));
      assert.deepStrictEqual(story.model.filters, {});
    }),
  );

  it.effect("another account keeps the filters but the account's own", () =>
    Effect.gen(function* rescopes() {
      const story = yield* page;
      const filters = { account: ["a"], payee: ["p"] };

      story
        .send(SchedulesPageMessage.ChangedFilters({ filters }))
        .props({ route: AppRoute.Schedules({ search: { account: "savings" } }) })
        .loaded("overview", overview)
        .loaded("found", []);
      assert.deepStrictEqual(story.model.filters, { payee: ["p"] });
    }),
  );

  it.effect("posts on its date or today, and says when that fails", () =>
    Effect.gen(function* posts() {
      const story = yield* page;

      story
        .send(SchedulesPageMessage.RequestedAction({ id: "Rent", action: "postToday" }))
        .expectExact(
          PostSchedule.make({ params: { book: "b1", id: "Rent" }, payload: { today: true } }),
        )
        .fail(PostSchedule, new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }))
        .expectExact(Notify.make({ title: "Can't reach reeve", type: "error" }))
        .resolve(Notify, Component.noop);
    }),
  );
});
