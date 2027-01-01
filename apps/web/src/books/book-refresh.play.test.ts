import { layer } from "@effect/vitest";
import type { Book, BookInfo } from "@reeve/contract";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { DeleteBook, ListBooks, UpdateBook } from "#api/operations";
import { book } from "#testing/fixtures";
import { appOver } from "#testing/page-setup";
import { serverAnswering } from "#testing/refusing-server";
import { LastBook } from "./queries/LastBook.ts";

const renamed: Book = { ...book, settings: { ...book.settings, name: "Household" } };

const trial: BookInfo = { id: "b2", name: "Trial", file: "/tmp/b2.sqlite" };

const kept: BookInfo = { id: "b1", name: "Kept", file: "/tmp/b1.sqlite" };

const app = Layer.unwrap(
  Effect.gen(function* answering() {
    const open = yield* Ref.make(book);
    const books = yield* Ref.make([kept, trial]);
    return appOver(
      serverAnswering(({ method }, { pathname }) => {
        if (method === "PATCH") {
          return Ref.set(open, renamed).pipe(Effect.as(renamed.settings));
        }
        if (method === "DELETE") {
          return Ref.set(books, [kept]).pipe(Effect.as({ deleted: trial.id }));
        }
        return pathname.endsWith("/books") ? Ref.get(books) : Ref.get(open);
      }),
    );
  }),
);

const Message = UiSchema.TaggedEnum({ ClickedRename: {}, ClickedDelete: {} });

const Shown = Html.component({
  name: "Shown",
  model: Schema.Null,
  message: Message,
  queries: {
    open: { query: LastBook, args: () => ({}) },
    books: { query: ListBooks, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      ClickedRename: ($) =>
        $.run(
          UpdateBook.make({ params: { book: "b1" }, payload: { name: "Household" } }).pipe(
            Command.asNoop,
          ),
        ),
      ClickedDelete: ($) =>
        $.run(DeleteBook.make({ params: { id: trial.id } }).pipe(Command.asNoop)),
    },
    view: (h) =>
      h.div(
        h.button.on("click", Message.ClickedRename()).children("Rename"),
        h.button.on("click", Message.ClickedDelete()).children("Delete"),
        Option.match(AsyncResult.value(h.queries.open), {
          onNone: () => null,
          onSome: ({ settings }) => h.p(settings.name),
        }),
        AsyncResult.getOrElse(h.queries.books, () => []).map(({ id, name }) =>
          h.li.key(id).children(name),
        ),
      ),
  })
  .pipe(Component.provide(app));

const host = app.pipe(Layer.provideMerge(TestHost.layer()));

layer(host, { buildPerTest: true })("a change to a book", (it) => {
  it.effect("shows the open book's new settings at once", () =>
    Effect.gen(function* renames() {
      const play = yield* HtmlPlay.make(Shown, {});
      yield* play.expect(Locator.text(book.settings.name)).toExist();
      yield* play.click(Locator.text("Rename"));
      yield* play.expect(Locator.text("Household")).toExist();
      yield* play.expect(Locator.text(book.settings.name)).toBeAbsent();
    }),
  );

  it.effect("drops a deleted book from the list at once", () =>
    Effect.gen(function* deletes() {
      const play = yield* HtmlPlay.make(Shown, {});
      yield* play.expect(Locator.text("Trial")).toExist();
      yield* play.click(Locator.text("Delete"));
      yield* play.expect(Locator.text("Trial")).toBeAbsent();
      yield* play.expect(Locator.text("Kept")).toExist();
    }),
  );
});
