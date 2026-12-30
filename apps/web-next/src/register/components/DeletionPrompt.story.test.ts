import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";
import { book, transaction } from "#testing/fixtures";
import type { Deletion } from "../deletion.ts";
import { DeleteTransactions } from "../services/DeleteTransactions.ts";
import { InspectDeletion } from "../services/InspectDeletion.ts";
import { MergeTransactions } from "../services/MergeTransactions.ts";
import { DeletionPrompt, DeletionPromptEvents, DeletionPromptMessage } from "./DeletionPrompt.ts";

const plain: Deletion = { ids: ["a"], reconciled: 0, fromBank: 0, gaps: [], copy: null };

const params = { book: "b1" };

const inspected = Effect.fnUntraced(function* inspected(deletion: Deletion) {
  const story = yield* Story.make(DeletionPrompt, { book, ids: deletion.ids });

  return story.resolve(InspectDeletion, deletion);
});

describe("asking before deleting", () => {
  it.effect("deletes at once what nothing speaks against", () =>
    Effect.gen(function* deletes() {
      const story = yield* inspected(plain);

      assert.isFalse(story.model.open);
      story
        .expectExact(DeleteTransactions.make({ params, payload: { ids: ["a"] } }))
        .resolve(DeleteTransactions, { deleted: ["a"] })
        .emitted(DeletionPromptEvents.Removed());
    }),
  );

  it.effect("asks first about a reconciled one, then says the person agreed", () =>
    Effect.gen(function* confirms() {
      const story = yield* inspected({ ...plain, reconciled: 1 });

      assert.isTrue(story.model.open);
      story
        .send(DeletionPromptMessage.ClickedDelete())
        .expectExact(
          DeleteTransactions.make({
            params,
            payload: { ids: ["a"], confirmReconciled: true },
          }),
        )
        .resolve(DeleteTransactions, { deleted: ["a"] })
        .emitted(DeletionPromptEvents.Removed());
      assert.isFalse(story.model.open);
    }),
  );

  it.effect("deletes nothing when cancelled", () =>
    Effect.gen(function* cancels() {
      const story = yield* inspected({ ...plain, fromBank: 1 });

      story.send(DeletionPromptMessage.Closed());
      assert.isFalse(story.model.open);
    }),
  );

  it.effect("merges into the copy entered by hand", () =>
    Effect.gen(function* merges() {
      const copy = { keep: "mine", drop: "a", payee: null, date: "2026-11-02" };
      const story = yield* inspected({ ...plain, fromBank: 1, copy });

      story
        .send(DeletionPromptMessage.ClickedMerge({ keep: copy.keep, drop: copy.drop }))
        .expectExact(MergeTransactions.make({ params, payload: { keep: "mine", drop: "a" } }))
        .resolve(MergeTransactions, transaction("mine"))
        .emitted(DeletionPromptEvents.Removed());
    }),
  );
});
