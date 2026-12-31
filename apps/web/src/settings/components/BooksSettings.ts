import { BookInfo } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui/badge";
import { Button } from "@reeve/ui/button";
import { AlertDialog } from "@reeve/ui/dialog";
import { Icon } from "@reeve/ui/icon";
import { Plus } from "@reeve/ui/icons";
import { whenDone } from "#api/operation";
import { DeleteBook, ListBooks, SetDefaultBook } from "#api/operations";
import { BookDialog } from "#books/components/BookDialog";
import { OpenBook } from "#books/components/OpenBook";
import { SwitchBook } from "#books/services/SwitchBook";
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

const troubleOf = ({ backupProblem, problem }: BookInfo): string | null => {
  if (problem !== undefined) {
    return `Cannot be opened: ${problem}`;
  }
  return backupProblem === undefined ? null : `Backup problem: ${backupProblem}`;
};

const bookRow = BooksSettingsDefinition.fragment((h, book: BookInfo) => {
  const isOpen = book.id === h.reads.book.id;
  const damaged = book.problem !== undefined;
  const trouble = troubleOf(book);
  return h.div
    .key(book.id)
    .class("flex items-center gap-2 py-3 text-sm")
    .children(
      h.div
        .class("flex min-w-0 flex-1 items-center gap-2")
        .children(
          h.div
            .class("flex min-w-0 flex-col")
            .children(
              h.span.class("truncate").children(book.name),
              trouble === null
                ? null
                : h.p.class("text-xs text-destructive-foreground").children(trouble),
            ),
          isOpen ? Badge(h, { variant: "secondary" }).children("Open") : null,
        ),
      isOpen || damaged
        ? null
        : Button(h, { variant: "outline" })
            .on("click", BooksSettingsMessage.ClickedOpen({ book: book.id }))
            .children("Open"),
      damaged
        ? null
        : Button(h, { variant: "outline" })
            .on("click", BooksSettingsMessage.ClickedDefault({ book: book.id }))
            .children("Make default"),
      Button(h, { variant: "destructive-outline", disabled: isOpen })
        .on("click", BooksSettingsMessage.ClickedDelete({ book }))
        .children("Delete"),
    );
});

export const BooksSettings = BooksSettingsDefinition.make({
  init: () => ({ creating: false, confirming: false, deleting: null }),
  update: {
    ClickedOpen: ($, { book }) => $.run(SwitchBook.make({ book, to: LANDS_ON })),
    ClickedDefault: ($, { book }) =>
      $.run(SetDefaultBook.make({ params: { id: book } }).pipe(Command.asNoop)),
    ClickedDelete: ($, { book }) => $.evolve({ confirming: true, deleting: book }),
    ConfirmedDelete: ($, { book }) =>
      $.run(
        DeleteBook.make({ params: { id: book } }).pipe(
          Command.map(whenDone(() => BooksSettingsMessage.ClosedDelete())),
        ),
      ),
    ClosedDelete: ($) => $.evolve({ confirming: false }),
    ClickedNew: ($) => $.evolve({ creating: true }),
    ClosedNew: ($) => $.evolve({ creating: false }),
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
            "Its file is removed with every account, transaction and budget in it. This cannot be undone. Its automatic backups stay on this computer.",
          onClose: BooksSettingsMessage.ClosedDelete(),
          footer: [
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
