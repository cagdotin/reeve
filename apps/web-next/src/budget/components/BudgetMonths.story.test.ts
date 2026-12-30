import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component, Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { UpdateCategory } from "#categories/services/UpdateCategory";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { SavePreference } from "#preferences/services/SavePreference";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { ApplyTemplates } from "#targets/services/ApplyTemplates";
import { book, budgetMonth, budgetView, category, categoryGroup, pane } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { AmountRequestSchema } from "../amounts.ts";
import { BudgetAskSchema } from "../ask.ts";
import type { BudgetAsk } from "../ask.ts";
import { groupFigure } from "../figure.ts";
import { UNFOLDED } from "../folding.ts";
import { budgetPane, BudgetRequestSchema } from "../request.ts";
import { MoveBudget } from "../services/MoveBudget.ts";
import { BudgetWriteSchema } from "../writes.ts";
import { BudgetMonths, BudgetMonthsMessage } from "./BudgetMonths.ts";

const MONTH = "2026-07";

const usual = categoryGroup("usual", [
  category("food", "usual"),
  category("snacks", "usual", "food"),
]);

const opened = (phone = false, month = MONTH) =>
  Story.make(BudgetMonths, { month, saved: { count: 2, folding: UNFOLDED } }).pipe(
    Effect.map((story) =>
      story
        .shared(OpenBook, book)
        .shared(Pane, { ...pane, open: false })
        .shared(Screen, { phone })
        .loaded("budget", budgetView([usual], [budgetMonth(month)]))
        .loaded("targets", []),
    ),
  );

const asked = (ask: BudgetAsk) => BudgetMonthsMessage.Asked({ ask });

const picked = (choice: string) => BudgetMonthsMessage.PickedView({ choice });

const toMonth = (month: string) => goToRoute(AppRoute.Budget({ search: { month } }));

const saved = (name: "collapsedGroups" | "collapsedCategories" | "budgetMonths", value: string) =>
  SavePreference.make({ name, value });

describe("the budget's months", () => {
  it.effect("step by keys and menu, and stop at the range's end", () =>
    Effect.gen(function* steps() {
      const story = yield* opened();

      story
        .send(BudgetMonthsMessage.PressedMonthKey({ choice: "next" }))
        .expectExact(toMonth("2026-08"))
        .resolve(Router.Push, "navigated");

      const last = yield* opened(false, "2027-11");

      last.send(picked("next"));
      assert.lengthOf(last.pending, 0);

      const phone = yield* opened(true, "2027-11");

      phone.send(picked("next")).expectExact(toMonth("2027-12")).resolve(Router.Push, "navigated");
    }),
  );

  it.effect("remember how many are shown", () =>
    Effect.gen(function* counts() {
      const story = yield* opened();

      story
        .send(picked("3"))
        .expectExact(saved("budgetMonths", "3"))
        .resolve(SavePreference, Component.noop);
      assert.strictEqual(story.model.count, 3);
      story.keepPending("budget");
    }),
  );
});

describe("folding the budget", () => {
  it.effect("folds everything, then unfolds it, and remembers both lists", () =>
    Effect.gen(function* folds() {
      const story = yield* opened();

      story
        .send(picked("fold"))
        .expectExact(
          saved("collapsedGroups", '["usual"]'),
          saved("collapsedCategories", '["food"]'),
        )
        .resolve(SavePreference, Component.noop)
        .resolve(SavePreference, Component.noop);
      story
        .send(picked("fold"))
        .expectExact(saved("collapsedGroups", "[]"), saved("collapsedCategories", "[]"))
        .resolve(SavePreference, Component.noop)
        .resolve(SavePreference, Component.noop);
    }),
  );
});

describe("what a row asks for", () => {
  it.effect("opens a figure's records in the pane", () =>
    Effect.gen(function* records() {
      const story = yield* opened();
      const figure = groupFigure(usual, MONTH);

      story
        .send(asked(BudgetAskSchema.Records({ figure })))
        .sent(Pane, budgetPane.open(BudgetRequestSchema.Listing({ figure })));
    }),
  );

  it.effect("hides a category, and says so when it cannot", () =>
    Effect.gen(function* hides() {
      const story = yield* opened();
      const write = BudgetWriteSchema.HideCategory({ category: "food", hidden: true });

      story
        .send(asked(BudgetAskSchema.Write({ write })))
        .expectExact(
          UpdateCategory.make({ params: { book: "b1", id: "food" }, payload: { hidden: true } }),
        )
        .fail(UpdateCategory, new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }))
        .expectExact(Notify.make({ type: "error", title: "Can't reach reeve" }))
        .resolve(Notify, Component.noop);
    }),
  );

  it.effect("applies a month's targets and tells how many categories they budgeted", () =>
    Effect.gen(function* applies() {
      const story = yield* opened();
      const write = BudgetWriteSchema.ApplyTargets({ month: MONTH });

      story
        .send(asked(BudgetAskSchema.Write({ write })))
        .resolve(ApplyTemplates, {
          month: MONTH,
          message: "templates-applied",
          applied: 2,
          errors: [],
        })
        .expectExact(
          Notify.make({
            type: "success",
            title: "Targets applied",
            description: "2 categories budgeted",
          }),
        )
        .resolve(Notify, Component.noop);
    }),
  );

  it.effect("closes the amount dialog with its answer and moves the money", () =>
    Effect.gen(function* answers() {
      const story = yield* opened();
      const request = AmountRequestSchema.Assigning({ month: MONTH, toBudget: 900 });

      story.send(asked(BudgetAskSchema.Amount({ request })));
      assert.isTrue(story.model.dialogOpen);

      story
        .send(
          BudgetMonthsMessage.AnsweredAmount({
            write: BudgetWriteSchema.Move({
              month: MONTH,
              from: "to-budget",
              to: "food",
              amount: 900,
            }),
          }),
        )
        .expectExact(
          MoveBudget.make({
            params: { book: "b1", month: MONTH },
            payload: { from: "to-budget", to: "food", amount: 900 },
          }),
        )
        .resolve(MoveBudget, { month: MONTH });
      assert.isFalse(story.model.dialogOpen);
    }),
  );
});
