import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { definePane, Pane, PaneMessage } from "./Pane.ts";

const notes = definePane(Schema.Struct({ note: Schema.String }));

const open = (note: string) => notes.open({ note });

const [Navigate] = Router.Attempt.members;

const elsewhere = Navigate.make({ href: "/budget", replace: false });

const editing = Effect.gen(function* editing() {
  const story = yield* Story.make(Pane, {});

  story.send(open("a"));

  return story;
});

const dirty = Effect.gen(function* dirty() {
  const story = yield* editing;

  story.send(PaneMessage.ChangedReports({ dirty: true }));

  return story;
});

const shownIn = (story: { readonly model: { readonly request: unknown } }) =>
  notes.shown(story.model)?.note ?? null;

describe("a clean pane", () => {
  it.effect("opens another record without asking, as a fresh editor", () =>
    Effect.gen(function* swaps() {
      const story = yield* editing;

      story.send(open("b"));

      assert.strictEqual(shownIn(story), "b");
      assert.strictEqual(story.model.opened, 2);
      assert.isNull(story.model.asking);
    }),
  );

  it.effect("closes without asking, and holds no navigation", () =>
    Effect.gen(function* closes() {
      const story = yield* editing;

      assert.deepStrictEqual(story.subscriptions, []);
      story.send(PaneMessage.RequestedClose());
      assert.isNull(shownIn(story));
    }),
  );

  it.effect("keeps a dialog out of the dock", () =>
    Effect.gen(function* dialogs() {
      const story = yield* Story.make(Pane, {});

      story.send(notes.openDialog({ note: "a" }));
      assert.isTrue(story.model.inDialog);
      story.send(open("b"));
      assert.isFalse(story.model.inDialog);
    }),
  );
});

describe("a pane with unsaved changes", () => {
  it.effect("asks before every way out, and Keep editing stays", () =>
    Effect.gen(function* asks() {
      const story = yield* dirty;

      assert.lengthOf(story.subscriptions, 1);

      for (const exit of [
        PaneMessage.RequestedClose(),
        open("b"),
        notes.openDialog({ note: "b" }),
        PaneMessage.AttemptedNavigation({ attempt: elsewhere }),
      ]) {
        story.send(exit);
        assert.isNotNull(story.model.asking);
        assert.strictEqual(shownIn(story), "a");
        story.send(PaneMessage.KeptEditing());
        assert.isNull(story.model.asking);
        assert.isTrue(story.model.dirty);
      }
    }),
  );

  it.effect("Discard goes where the person was going", () =>
    Effect.gen(function* discards() {
      const story = yield* dirty;

      story.send(open("b")).send(PaneMessage.DiscardedChanges());
      assert.strictEqual(shownIn(story), "b");
      assert.deepStrictEqual(story.subscriptions, []);

      story.send(PaneMessage.ChangedReports({ dirty: true }));
      story
        .send(PaneMessage.AttemptedNavigation({ attempt: elsewhere }))
        .send(PaneMessage.DiscardedChanges())
        .expectExact(Router.Retry);
      assert.isNull(shownIn(story));
      assert.deepStrictEqual(story.subscriptions, []);
      story.resolve(Router.Retry, "navigated");
    }),
  );

  it.effect("Save and continue asks the editor, and leaves once the write lands", () =>
    Effect.gen(function* saves() {
      const story = yield* dirty;

      story.send(open("b")).send(PaneMessage.AskedToSave());
      assert.isTrue(story.model.saveAsked);
      story.send(PaneMessage.StartedSave());
      assert.isFalse(story.model.saveAsked);
      assert.strictEqual(shownIn(story), "a");
      story.send(PaneMessage.SucceededSave());
      assert.strictEqual(shownIn(story), "b");
      assert.isFalse(story.model.saving);
    }),
  );

  it.effect("a failed save stays with its reason and forgets the way out", () =>
    Effect.gen(function* fails() {
      const story = yield* dirty;

      story
        .send(PaneMessage.RequestedClose())
        .send(PaneMessage.AskedToSave())
        .send(PaneMessage.StartedSave())
        .send(PaneMessage.FailedSave({ message: "Disk full" }));

      assert.strictEqual(story.model.error, "Disk full");
      assert.isNull(story.model.asking);
      assert.strictEqual(shownIn(story), "a");
      story.send(PaneMessage.StartedSave());
      assert.isNull(story.model.error);
    }),
  );

  it.effect("Cancel leaves without asking", () =>
    Effect.gen(function* cancels() {
      const story = yield* dirty;

      story.send(PaneMessage.CancelledEditor());
      assert.isNull(shownIn(story));
    }),
  );

  it.effect("closes when the page it belongs to is left", () =>
    Effect.gen(function* leaves() {
      const story = yield* dirty;

      story.send(PaneMessage.LeftPage());
      assert.isNull(shownIn(story));
      assert.deepStrictEqual(story.subscriptions, []);
    }),
  );
});

describe("a pane that is saving", () => {
  it.effect("lets nothing out until the write is done, then closes", () =>
    Effect.gen(function* waits() {
      const story = yield* dirty;

      story.send(PaneMessage.StartedSave());

      for (const exit of [
        PaneMessage.RequestedClose(),
        open("b"),
        PaneMessage.AttemptedNavigation({ attempt: elsewhere }),
        PaneMessage.AskedToSave(),
      ]) {
        story.send(exit);
        assert.strictEqual(shownIn(story), "a");
        assert.isNull(story.model.asking);
        assert.isFalse(story.model.saveAsked);
      }

      story.send(PaneMessage.SucceededSave());
      assert.isNull(shownIn(story));
    }),
  );
});
