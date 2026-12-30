import { BookInfo } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui-next/badge";
import { Button } from "@reeve/ui-next/button";
import { AlertDialog } from "@reeve/ui-next/dialog";
import { Icon } from "@reeve/ui-next/icon";
import { Plus } from "@reeve/ui-next/icons";
import { describeFailure, FailureSchema } from "#api/failure";
import { BookDialog } from "#books/components/BookDialog";
import { OpenBook } from "#books/components/OpenBook";
import { ListBooks } from "#books/queries/ListBooks";
import { DeleteBook } from "#books/services/DeleteBook";
import { SetDefaultBook } from "#books/services/SetDefaultBook";
import { SwitchBook } from "#books/services/SwitchBook";
import { notifyFailure } from "#toasts/services/Notify";
import { Group, Groups } from "./layout.ts";

const LANDS_ON = "/budget";

const BooksSettingsMessage = UiSchema.TaggedEnum({
  ClickedOpen: { book: Schema.String },
  ClickedDefault: { book: Schema.String },
  ClickedDelete: { book: BookInfo },
  ConfirmedDelete: { book: Schema.String },
  ClosedDelete: {},
  ClickedNew: {},
  ClosedNew: {},
  FailedWrite: FailureSchema.fields,
});

const BooksSettingsDefinition = Html.component({
  name: "BooksSettings",
  model: Schema.Struct({
    creating: Schema.Boolean,
    confirming: Schema.Boolean,
    deleting: Schema.NullOr(BookInfo),
  }),
  message: BooksSettingsMessage,
  reads: { book: OpenBook },
  queries: { books: { query: ListBooks, args: () => ({}) } },
});

const bookRow = BooksSettingsDefinition.fragment((h, book: BookInfo) => {
  const isOpen = book.id === h.reads.book.id;

  return h.div
    .key(book.id)
    .class("flex items-center gap-2 py-3 text-sm")
    .children(
      h.span
        .class("flex min-w-0 flex-1 items-center gap-2")
        .children(
          h.span.class("truncate").children(book.name),
          isOpen ? Badge(h, { variant: "secondary" }).children("Open") : null,
        ),
      isOpen
        ? null
        : Button(h, { variant: "outline" })
            .on("click", BooksSettingsMessage.ClickedOpen({ book: book.id }))
            .children("Open"),
      Button(h, { variant: "outline" })
        .on("click", BooksSettingsMessage.ClickedDefault({ book: book.id }))
        .children("Make default"),
      Button(h, { variant: "destructive-outline", disabled: isOpen })
        .on("click", BooksSettingsMessage.ClickedDelete({ book }))
        .children("Delete"),
    );
});

const failed = (problem: { readonly message: string }) =>
  BooksSettingsMessage.FailedWrite(describeFailure(problem));

export const BooksSettings = BooksSettingsDefinition.make({
  init: () => ({ creating: false, confirming: false, deleting: null }),
  update: {
    ClickedOpen: ($, { book }) => $.run(SwitchBook.make({ book, to: LANDS_ON })),
    ClickedDefault: ($, { book }) =>
      $.run(
        SetDefaultBook.make({ params: { id: book } }).pipe(
          Command.match({ onSuccess: () => Component.noop, onFailure: failed }),
        ),
      ),
    ClickedDelete: ($, { book }) => $.evolve({ confirming: true, deleting: book }),
    ConfirmedDelete: ($, { book }) =>
      $.run(
        DeleteBook.make({ params: { id: book } }).pipe(
          Command.match({
            onSuccess: () => BooksSettingsMessage.ClosedDelete(),
            onFailure: failed,
          }),
        ),
      ),
    ClosedDelete: ($) => $.evolve({ confirming: false }),
    ClickedNew: ($) => $.evolve({ creating: true }),
    ClosedNew: ($) => $.evolve({ creating: false }),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { confirming, creating, deleting }) => {
    const books = AsyncResult.getOrElse(h.queries.books, () => []);

    return Groups(h, [
      Group(h, "On this computer", [
        ...books.map((book) => bookRow(h, book)),
        h.div
          .key("new")
          .class("py-3")
          .children(
            Button(h, { variant: "outline" })
              .on("click", BooksSettingsMessage.ClickedNew())
              .children(Icon(h, Plus), "New book"),
          ),
        BookDialog(h, {
          key: "creating",
          props: { open: creating, to: LANDS_ON },
          onEmit: { Closed: () => BooksSettingsMessage.ClosedNew() },
        }),
        AlertDialog(h, {
          key: "deleting",
          open: confirming,
          title: `Delete ${deleting?.name ?? ""}?`,
          description:
            "Its file is removed with every account, transaction and budget in it. This cannot be undone.",
          onClose: BooksSettingsMessage.ClosedDelete(),
          footer: [
            Button(h, { variant: "ghost" })
              .on("click", BooksSettingsMessage.ClosedDelete())
              .children("Cancel"),
            Button(h, { variant: "destructive", loading: h.isRunning(DeleteBook) })
              .on("click", () =>
                deleting === null
                  ? undefined
                  : BooksSettingsMessage.ConfirmedDelete({ book: deleting.id }),
              )
              .children("Delete book"),
          ],
        }),
      ]),
    ]);
  },
});
