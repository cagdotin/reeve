import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { book, pane, ruleActivity } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { draftForPayee } from "../draft.ts";
import { rulePane, RuleRequestSchema } from "../request.ts";
import { RulesPageMessage, RulesPage } from "./RulesPage.ts";

const totals = { active: 0, transactions: 0, covered: 0, uncategorized: 0 };

const overview = {
  rules: [ruleActivity("a"), ruleActivity("b")],
  unreadable: [],
  summary: { ...totals, previous: null },
  months: [],
  suggestions: [],
  suggestionCount: 0,
  uncategorizedPayees: 0,
};

const page = Story.make(RulesPage, {
  route: AppRoute.Rules({ search: { payee: ["grocer"] } }),
}).pipe(
  Effect.map((story) =>
    story
      .shared(OpenBook, book)
      .loaded("accounts", [])
      .loaded("categories", [])
      .loaded("payees", [])
      .loaded("overview", overview)
      .shared(Pane, pane),
  ),
);

describe("the Rules page", () => {
  it.effect("starts on the payee the address names", () =>
    Effect.gen(function* starts() {
      const story = yield* page;
      assert.deepStrictEqual(story.model.filters, { payee: ["grocer"] });
    }),
  );

  it.effect("a payee worth a rule opens its rule in the pane, and closes the list", () =>
    Effect.gen(function* picks() {
      const story = yield* page;
      story
        .send(RulesPageMessage.ChangedListing({ listing: "all" }))
        .send(RulesPageMessage.PickedPayee({ payee: "cafe", category: "food" }))
        .sent(
          Pane,
          rulePane.open(RuleRequestSchema.Editing({ rule: draftForPayee("cafe", "food") })),
        );
      assert.isNull(story.model.listing);
    }),
  );

  it.effect("deleting a rule reeve cannot read closes its list and asks first", () =>
    Effect.gen(function* unreadable() {
      const story = yield* page;
      const rule = {
        ...ruleActivity("a"),
        conditions: [],
        actions: [],
        unreadable: {
          reason: "Its conditions are no list",
          runs: false,
          conditions: 5,
          actions: [],
        },
      };
      story
        .send(RulesPageMessage.ChangedListing({ listing: "unreadable" }))
        .send(RulesPageMessage.RequestedDelete({ rules: [rule] }));
      assert.isNull(story.model.listing);
      assert.isTrue(story.model.deleting.open);
      assert.deepStrictEqual(
        story.model.deleting.rules.map(({ id }) => id),
        ["a"],
      );
    }),
  );

  it.effect("forgets the selection once it is deleted, and says how many went", () =>
    Effect.gen(function* deletes() {
      const story = yield* page;
      story
        .send(RulesPageMessage.ToggledAll({ ids: ["a", "b"] }))
        .send(RulesPageMessage.RequestedDelete({ rules: overview.rules }));
      assert.isTrue(story.model.deleting.open);
      story.send(RulesPageMessage.ClosedDelete());
      assert.deepStrictEqual(story.model.chosen, ["a", "b"]);
      story
        .send(RulesPageMessage.RequestedDelete({ rules: overview.rules }))
        .send(RulesPageMessage.DeletedRules({ count: 2 }))
        .expectExact(Notify.make({ type: "success", title: "Deleted 2 rules" }))
        .resolve(Notify, Component.noop);
      assert.deepStrictEqual([story.model.chosen, story.model.deleting.open], [[], false]);
    }),
  );
});
