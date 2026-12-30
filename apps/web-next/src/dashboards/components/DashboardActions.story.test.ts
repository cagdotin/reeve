import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { Navigation } from "#navigation";
import { book, dashboard, widget } from "#testing/fixtures";
import { DeleteDashboard } from "../services/DeleteDashboard.ts";
import { DuplicateDashboard } from "../services/DuplicateDashboard.ts";
import { ReorderDashboards } from "../services/ReorderDashboards.ts";
import { DashboardActions, DashboardActionsMessage } from "./DashboardActions.ts";

const bills = dashboard("Bills", { widgets: [widget("home-insight")] });

const today = dashboard("Today", { isDefault: true });

const actions = Story.make(DashboardActions, { dashboards: [today, bills], shown: bills }).pipe(
  Effect.map((story) => story.shared(OpenBook, book)),
);

const picked = (value: string) => DashboardActionsMessage.PickedItem({ value });

describe("DashboardActions", () => {
  it.effect("asks before deleting, then opens the default dashboard", () =>
    Effect.gen(function* deletes() {
      const story = yield* actions;

      story
        .send(picked("delete"))
        .send(DashboardActionsMessage.ClickedConfirm())
        .expectExact(DeleteDashboard.make({ params: { book: "b1", id: "Bills" } }))
        .resolve(DeleteDashboard, { deleted: "Bills" })
        .expectExact(Navigation.Home.push({}))
        .resolve(Router.Push, "navigated");
    }),
  );

  it.effect("opens a copy once it is made", () =>
    Effect.gen(function* duplicates() {
      const story = yield* actions;

      story
        .send(picked("duplicate"))
        .send(DashboardActionsMessage.SavedCopy({ name: "Bills copy" }))
        .expectExact(DuplicateDashboard)
        .resolve(DuplicateDashboard, dashboard("copy"))
        .expectExact(Navigation.Home.push({ search: { dashboard: "copy" } }))
        .resolve(Router.Push, "navigated");
    }),
  );

  it.effect("moves a dashboard before its neighbour", () =>
    Effect.gen(function* moves() {
      const story = yield* actions;

      story
        .send(picked("earlier"))
        .expectExact(
          ReorderDashboards.make({
            params: { book: "b1" },
            payload: { ids: ["Bills", "Today"] },
          }),
        )
        .resolve(ReorderDashboards, []);
    }),
  );
});
