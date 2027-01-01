import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { ReturnFocus } from "@reeve/ui/return-focus";
import { DeleteBook } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { SwitchBook } from "#books/services/SwitchBook";
import { book } from "#testing/fixtures";
import { BooksSettings } from "./BooksSettings.ts";

const button = (name: string) => HtmlLocator.role("button", { name });

const second = HtmlScene.make(BooksSettings, {}).pipe(
  Effect.map((scene) =>
    scene
      .shared(OpenBook, { ...book, id: "b9" })
      .loaded("books", [{ id: "b2", name: "Second", file: "/tmp/b2.sqlite" }])
      .expectMount(ReturnFocus({ open: false })),
  ),
);

const confirm = HtmlLocator.role("alertdialog", { name: "Delete Second?" });

describe("the books on this computer", () => {
  it.effect("asks before deleting a book, and closes once it is gone", () =>
    Effect.gen(function* deletes() {
      const scene = yield* second;
      scene
        .click(button("Delete"))
        .expectNone()
        .expect(confirm)
        .toExist()
        .click(button("Delete book"))
        .expectExact(DeleteBook.make({ params: { id: "b2" } }))
        .resolve(DeleteBook, { deleted: "b2" })
        .expect(confirm)
        .toBeAbsent();
    }),
  );

  it.effect("deletes nothing when the confirmation is cancelled", () =>
    Effect.gen(function* cancels() {
      const scene = yield* second;
      scene
        .click(button("Delete"))
        .click(button("Cancel"))
        .expectNone()
        .expect(confirm)
        .toBeAbsent();
    }),
  );

  it.effect("does not offer to delete the book that is open", () =>
    Effect.gen(function* open() {
      const scene = yield* second;
      scene
        .loaded("books", [{ id: "b9", name: "Current", file: "/tmp/b9.sqlite" }])
        .expect(button("Delete"))
        .toBeDisabled();
    }),
  );

  it.effect("says why a book cannot be opened, and offers only to delete it", () =>
    Effect.gen(function* damaged() {
      const scene = yield* second;
      const problem = "file is not a database";
      scene
        .loaded("books", [{ id: "b2", name: "b2", file: "/tmp/b2.sqlite", problem }])
        .expect(HtmlLocator.role("paragraph"))
        .toHaveText(`Cannot be opened: ${problem}`)
        .expect(button("Open"))
        .toBeAbsent()
        .expect(button("Make default"))
        .toBeAbsent()
        .expect(button("Delete"))
        .toExist();
    }),
  );

  it.effect("says when a book is not backed up", () =>
    Effect.gen(function* notBackedUp() {
      const scene = yield* second;
      scene
        .loaded("books", [
          { id: "b2", name: "Second", file: "/tmp/b2.sqlite", backupProblem: "disk full" },
        ])
        .expect(HtmlLocator.role("paragraph"))
        .toHaveText("disk full")
        .expect(button("Open"))
        .toExist();
    }),
  );

  it.effect("opens another book on its budget", () =>
    Effect.gen(function* opens() {
      const scene = yield* second;
      scene
        .click(button("Open"))
        .expectExact(SwitchBook.make({ book: "b2", to: "/budget" }))
        .resolve(SwitchBook, Component.noop);
    }),
  );
});
