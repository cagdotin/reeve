import { BookNotFound, InvalidRequest } from "@reeve/contract";
import { Books } from "@reeve/engine";
import type { Book } from "@reeve/engine";
import { Effect, Layer, PubSub, Semaphore, Stream } from "effect";
import { readSettings } from "../../../../packages/engine/src/book.ts";
import { inTransaction, openDatabase } from "../../../../packages/engine/src/db/open.ts";
import { problemsOf } from "../../../../packages/engine/src/integrity.ts";
import { initializeDashboards } from "../../../../packages/engine/src/reports/initialize.ts";
import { advanceSchedules } from "../../../../packages/engine/src/schedules/schedules.ts";
import { noStepAuthors } from "../../../../packages/engine/src/step-authors.ts";

const ID = "demo";

const openBook = (report: Book["report"]): Book => {
  const { client, db } = openDatabase(ID);
  const book = {
    id: ID,
    file: ID,
    db,
    client,
    authors: noStepAuthors(),
    caller: null,
    report,
  };
  initializeDashboards(book);
  inTransaction(client, () => advanceSchedules(book));
  return book;
};

const ifDemo = <A>(id: string, answer: Effect.Effect<A>): Effect.Effect<A, BookNotFound> =>
  id === ID ? answer : Effect.fail(new BookNotFound({ book: id }));

export const forgetUndoSteps = Effect.gen(function* forgetUndoSteps() {
  const books = yield* Books;
  const { client } = yield* books.open(ID);
  client.exec("DELETE FROM undo_log");
});

export const booksInThePage = (onChange: Effect.Effect<void>) =>
  Layer.effect(
    Books,
    Effect.gen(function* demoBooks() {
      const runHere = Effect.runSyncWith(yield* Effect.context());
      const changes = yield* PubSub.unbounded<{ readonly book: string }>();
      const turn = yield* Semaphore.make(1);
      const book = openBook((message, cause) => {
        runHere(Effect.logError(message, cause));
      });
      const info = Effect.sync(() => ({
        id: ID,
        name: readSettings(book.db).name,
        file: book.file,
      }));
      return Books.of({
        home: "/",
        list: info.pipe(Effect.map((only) => [only])),
        create: Effect.fn("Books.create")(() =>
          Effect.fail(new InvalidRequest({ message: "The demo has one book" })),
        ),
        open: Effect.fn("Books.open")((id: string | undefined) =>
          ifDemo(id ?? ID, Effect.succeed(book)),
        ),
        describe: () => ({ id: ID, file: book.file, settings: readSettings(book.db) }),
        setDefault: Effect.fn("Books.setDefault")((id: string) => ifDemo(id, info)),
        check: Effect.fn("Books.check")((id: string) =>
          ifDemo(
            id,
            Effect.sync(() => {
              const problems = problemsOf(book.client);
              return {
                id,
                file: book.file,
                ok: problems.length === 0,
                problems,
                backups: [],
                backupProblem: null,
              };
            }),
          ),
        ),
        remove: Effect.fn("Books.remove")((id: string) => ifDemo(id, Effect.void)),
        inTurn: () => (write) => turn.withPermit(write),
        changed: Effect.fn("Books.changed")((id: string) =>
          onChange.pipe(Effect.andThen(PubSub.publish(changes, { book: id })), Effect.asVoid),
        ),
        changes: Stream.fromPubSub(changes),
      });
    }),
  );
