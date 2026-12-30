import { BookNotFound, InvalidRequest, StorageError } from "@reeve/contract";
import type { Book as BookValue, BookChange, BookInfo, BudgetType } from "@reeve/contract";
import { Context, Duration, Effect, Layer, PubSub, Schedule, Stream, Schema } from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Book operations run synchronously inside a node:sqlite transaction, so the file work beside them stays synchronous.
import { existsSync, mkdirSync } from "node:fs";
import { readSettings, writeSettings } from "./book.ts";
import type { Book } from "./book.ts";
import { inTransaction, openDatabase } from "./db/open.ts";
import {
  bookFile,
  bookIds,
  booksDir,
  readHomeConfig,
  removeBookFiles,
  writeHomeConfig,
} from "./home.ts";
import { createDefaultCategories } from "./ledger/categories.ts";
import { initializeDashboards } from "./reports/initialize.ts";
import { advanceSchedules } from "./schedules/schedules.ts";

const slugify = (name: string) =>
  name
    .normalize("NFKD")
    .replaceAll(/[̀-ͯ]/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "") || "book";

export interface NewBook {
  readonly name: string;
  readonly currency?: string;
  readonly budgetType?: BudgetType;
  readonly empty?: boolean;
}

export class Books extends Context.Service<
  Books,
  {
    readonly home: string;
    readonly list: Effect.Effect<readonly BookInfo[], StorageError>;
    readonly create: (input: NewBook) => Effect.Effect<BookValue, InvalidRequest | StorageError>;
    readonly open: (id: string | undefined) => Effect.Effect<Book, BookNotFound | StorageError>;
    readonly describe: (book: Book) => BookValue;
    readonly setDefault: (id: string) => Effect.Effect<BookInfo, BookNotFound | StorageError>;
    readonly remove: (id: string) => Effect.Effect<void, BookNotFound | StorageError>;
    readonly changed: (id: string) => Effect.Effect<void>;
    readonly changes: Stream.Stream<BookChange>;
  }
>()("@reeve/engine/books") {
  static readonly layer = (options: { readonly home: string }) =>
    Layer.effect(
      Books,
      Effect.gen(function* layer() {
        const { home } = options;
        const pubsub = yield* PubSub.unbounded<BookChange>();
        const runHere = Effect.runSyncWith(yield* Effect.context());
        const open = new Map<string, Book>();
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            for (const book of open.values()) {
              book.client.close();
            }

            open.clear();
          }),
        );

        const storage = (message: string) => (cause: unknown) =>
          new StorageError({ message, cause });

        const advance = (book: Book): boolean => {
          const result = inTransaction(book.client, () => advanceSchedules(book));

          return result.posted.length + result.advanced.length + result.completed.length > 0;
        };

        const handle = (id: string): Book => {
          const known = open.get(id);

          if (known !== undefined) {
            return known;
          }

          const file = bookFile(home, id);
          const existed = existsSync(file);
          const { db, client } = openDatabase(file);
          const book = { id, file, db, client };

          try {
            initializeDashboards(book);
          } catch (error) {
            client.close();
            throw error;
          }

          open.set(id, book);

          if (existed) {
            try {
              advance(book);
            } catch (error) {
              runHere(Effect.logError(`reeve: could not run the schedules of ${id}`, error));
            }
          }

          return book;
        };

        yield* Effect.forkScoped(
          Effect.suspend(() =>
            Effect.forEach([...open.values()], (book) =>
              Effect.sync(() => advance(book)).pipe(
                Effect.flatMap((changed) =>
                  changed ? PubSub.publish(pubsub, { book: book.id }) : Effect.void,
                ),
                Effect.ignore,
              ),
            ),
          ).pipe(
            Effect.repeat(Schedule.spaced(Duration.hours(1))),
            Effect.delay(Duration.hours(1)),
          ),
        );

        const describe = (book: Book): BookValue => ({
          id: book.id,
          file: book.file,
          settings: readSettings(book.db),
        });

        const info = (book: Book): BookInfo => ({
          id: book.id,
          name: readSettings(book.db).name,
          file: book.file,
        });

        const createSync = (input: NewBook): BookValue => {
          const name = input.name.trim();

          if (name === "") {
            throw new InvalidRequest({ message: "A book needs a name" });
          }

          mkdirSync(booksDir(home), { recursive: true });
          const taken = new Set(bookIds(home));
          const base = slugify(name);
          let id = base;

          for (let n = 2; taken.has(id); n += 1) {
            id = `${base}-${n}`;
          }

          const book = handle(id);
          inTransaction(
            book.client,
            () => {
              writeSettings(book.db, {
                name,
                currency: input.currency ?? "USD",
                budgetType: input.budgetType ?? "envelope",
              });

              if (input.empty !== true) {
                createDefaultCategories(book);
              }
            },
            { record: false },
          );

          if (readHomeConfig(home).defaultBook === undefined) {
            writeHomeConfig(home, { defaultBook: id });
          }

          return describe(book);
        };

        const tryStorage = <A>(message: string, run: () => A) =>
          Effect.try({ try: run, catch: storage(message) });

        const tryRefusable = <A>(message: string, run: () => A) =>
          Effect.try({
            try: run,
            catch: (error) => (Schema.is(InvalidRequest)(error) ? error : storage(message)(error)),
          });

        const resolve = (
          id: string | undefined,
        ): Effect.Effect<string, BookNotFound | StorageError> =>
          Effect.gen(function* resolve() {
            if (id !== undefined) {
              if (!existsSync(bookFile(home, id))) {
                return yield* new BookNotFound({ book: id });
              }

              return id;
            }

            const configured = readHomeConfig(home).defaultBook;

            if (configured !== undefined && existsSync(bookFile(home, configured))) {
              return configured;
            }

            const first = bookIds(home)[0];

            if (first !== undefined) {
              return first;
            }

            const created = yield* tryStorage("Could not create the first book", () =>
              createSync({ name: "My Budget" }),
            );

            return created.id;
          });

        return Books.of({
          home,
          list: tryStorage("Could not list the books", () =>
            bookIds(home).map((id) => info(handle(id))),
          ),
          create: Effect.fn("Books.create")((input: NewBook) =>
            tryRefusable("Could not create the book", () => createSync(input)),
          ),
          open: Effect.fn("Books.open")((id: string | undefined) =>
            Effect.flatMap(resolve(id), (resolved) =>
              tryStorage(`Could not open the book ${resolved}`, () => handle(resolved)),
            ),
          ),
          describe,
          setDefault: Effect.fn("Books.setDefault")((id: string) =>
            Effect.flatMap(resolve(id), (resolved) =>
              tryStorage("Could not set the default book", () => {
                writeHomeConfig(home, { ...readHomeConfig(home), defaultBook: resolved });

                return info(handle(resolved));
              }),
            ),
          ),
          remove: Effect.fn("Books.remove")((id: string) =>
            Effect.flatMap(resolve(id), (resolved) =>
              tryStorage("Could not delete the book", () => {
                open.get(resolved)?.client.close();
                open.delete(resolved);
                removeBookFiles(home, resolved);
                const config = readHomeConfig(home);

                if (config.defaultBook === resolved) {
                  writeHomeConfig(home, {});
                }
              }),
            ),
          ),
          changed: Effect.fn("Books.changed")((id: string) =>
            Effect.asVoid(PubSub.publish(pubsub, { book: id })),
          ),
          changes: Stream.fromPubSub(pubsub),
        });
      }),
    );
}
