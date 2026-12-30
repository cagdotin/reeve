import type { CategoryTargets } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { Screen } from "#shell/components/Screen";
import { book, category, categoryGroup } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { withChoice } from "../draft.ts";
import { ApplyCategoryTemplates } from "../services/ApplyCategoryTemplates.ts";
import { SetCategoryTargets } from "../services/SetCategoryTargets.ts";
import { TargetEditor, TargetEditorEvents, TargetEditorMessage } from "./TargetEditor.ts";

const food = category("food", "usual");

const saved: CategoryTargets = {
  category: "food",
  name: "food",
  targets: [{ type: "goal", amount: 500 }],
  leftovers: [{ kind: "give-back" }],
  sentences: ["Reach a balance of 5.00"],
  lines: ["#goal 5"],
  unreadable: [],
};

const editor = (budgetType: "envelope" | "tracking" = "envelope") =>
  Story.make(TargetEditor, {
    open: true,
    request: { category: food, month: "2026-07" },
    groups: [categoryGroup("usual", [food])],
    saved,
    schedules: [],
  }).pipe(
    Effect.map((story) =>
      story
        .shared(OpenBook, { ...book, settings: { ...book.settings, budgetType } })
        .shared(Screen, { phone: false })
        .keepPending("preview"),
    ),
  );

const written = (payload: Parameters<typeof SetCategoryTargets.make>[0]["payload"]) =>
  SetCategoryTargets.make({ params: { book: "b1", category: "food" }, payload });

describe("the target editor", () => {
  it.effect("saves the changed targets, then applies them and closes", () =>
    Effect.gen(function* saves() {
      const story = yield* editor();
      const target = { type: "goal", amount: 900 } as const;

      story
        .send(TargetEditorMessage.ChangedTarget({ entry: { key: "saved-0", target } }))
        .keepPending("preview")
        .send(TargetEditorMessage.ClickedSave())
        .expectExact(written({ targets: [target], leftovers: [{ kind: "give-back" }] }))
        .resolve(SetCategoryTargets, { ...saved, targets: [target] });
      assert.deepStrictEqual(story.model.done?.targets, [target]);

      story
        .send(TargetEditorMessage.ClickedApply())
        .resolve(ApplyCategoryTemplates, {
          month: "2026-07",
          message: "templates-applied",
          applied: 1,
          errors: [],
        })
        .emitted(TargetEditorEvents.Closed())
        .resolve(Notify, Component.noop);
    }),
  );

  it.effect("refuses to save a leftover rule that is not finished", () =>
    Effect.gen(function* refuses() {
      const story = yield* editor();

      story.send(TargetEditorMessage.AddedPool()).send(TargetEditorMessage.ClickedSave());
      assert.lengthOf(story.pending, 0);
    }),
  );

  it.effect("leaves the leftover rules alone in a tracking budget", () =>
    Effect.gen(function* tracks() {
      const story = yield* editor("tracking");

      story
        .send(TargetEditorMessage.RemovedTarget({ key: "saved-0" }))
        .send(TargetEditorMessage.ClickedSave())
        .expectExact(written({ targets: [] }))
        .fail(
          SetCategoryTargets,
          new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }),
        )
        .expectExact(Notify.make({ title: "Can't reach reeve", type: "error" }))
        .resolve(Notify, Component.noop);
    }),
  );

  it.effect("adds a target of the kind picked, each under its own key", () =>
    Effect.gen(function* adds() {
      const story = yield* editor();

      story
        .send(TargetEditorMessage.ClickedAdd())
        .send(TargetEditorMessage.PickedKind({ kind: "fixed" }))
        .keepPending("preview")
        .send(TargetEditorMessage.PickedKind({ kind: "history" }))
        .keepPending("preview");
      assert.isFalse(story.model.picking);
      assert.deepStrictEqual(
        story.model.draft?.entries.map(({ key }) => key),
        ["saved-0", "added-0", "added-1"],
      );

      const { leftovers } = story.model.draft ?? { leftovers: null };

      assert.isNotNull(leftovers);

      if (leftovers !== null) {
        story.send(TargetEditorMessage.ChangedLeftovers({ form: withChoice(leftovers, "keep") }));
        assert.strictEqual(story.model.draft?.leftovers.choice.kind, "keep");
      }
    }),
  );
});
