import { BookNotFound, InvalidRequest, StorageError } from "@reeve/contract";
import type { Book as BookValue, BookChange, BookCheck, BookInfo } from "@reeve/contract";
import {
  Context,
  Duration,
  Effect,
  Layer,
  PubSub,
  Schedule,
  Semaphore,
  Stream,
  Schema,
} from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Book operations run synchronously inside a node:sqlite transaction, so the file work beside them stays synchronous.
import { existsSync, mkdirSync } from "node:fs";
import type { OperationInput } from "./handler.ts";
import { readSettings, writeSettings } from "./book.ts";
import type { Book } from "./book.ts";
import { backUpBeforeUpdate, backUpDaily, listBackups } from "./backups.ts";
import {
  createBookFile,
  fileIdentity,
  refuseEmptiedFile,
  rememberWal,
  setAsideWalOfReplacedBook,
  whileLocked,
} from "./book-files.ts";
import { refuseUpdateFromACheckout } from "./checkout.ts";
import { inTransaction, openDatabase } from "./db/open.ts";
import {
  backedUpIds,
  backupsDir,
  bookFile,
  bookIds,
  booksDir,
  hasBook,
  isBookId,
  readHomeConfig,
  removeBookFiles,
  writeHomeConfig,
} from "./home.ts";
import { problemsOf } from "./integrity.ts";
import { createDefaultCategories } from "./ledger/categories.ts";
import { initializeDashboards } from "./reports/initialize.ts";
import { advanceSchedules } from "./schedules/schedules.ts";
import { noStepAuthors } from "./step-authors.ts";

const slugify = (name: string) =>
  name
    .normalize("NFKD")
    .replaceAll(/[̀-ͯ]/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "") || "book";

const storage = (message: string) => (cause: unknown) => new StorageError({ message, cause });

interface OpenBook extends Book {
  readonly identity: string | null;
}

const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

const unopened = (id: string) => (cause: unknown) =>
  new StorageError({ message: `Could not open the book ${id}: ${reasonOf(cause)}`, cause });

const advance = (book: Book): boolean => {
  const result = inTransaction(book.client, () => advanceSchedules(book));
  return result.posted.length + result.advanced.length + result.completed.length > 0;
};

const describe = (book: Book): BookValue => ({
  id: book.id,
  file: book.file,
  settings: readSettings(book.db),
});

const tryStorage = <A>(message: string, run: () => A) =>
  Effect.try({ try: run, catch: storage(message) });

const tryRefusable = <A>(message: string, run: () => A) =>
  Effect.try({
    try: run,
    catch: (error) => (Schema.is(InvalidRequest)(error) ? error : storage(message)(error)),
  });

interface Turn {
  readonly lock: Semaphore.Semaphore;
  waiting: number;
}

export class Books extends Context.Service<
  Books,
  {
    readonly home: string;
    readonly list: Effect.Effect<readonly BookInfo[], StorageError>;
    readonly create: (
      input: OperationInput<"create_book">,
    ) => Effect.Effect<BookValue, InvalidRequest | StorageError>;
    readonly open: (id: string | undefined) => Effect.Effect<Book, BookNotFound | StorageError>;
    readonly describe: (book: Book) => BookValue;
    readonly setDefault: (id: string) => Effect.Effect<BookInfo, BookNotFound | StorageError>;
    readonly check: (id: string) => Effect.Effect<BookCheck, BookNotFound | StorageError>;
    readonly remove: (id: string) => Effect.Effect<void, BookNotFound | StorageError>;
    readonly inTurn: (
      id: string,
    ) => <A, E, R>(write: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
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
        const open = new Map<string, OpenBook>();
        const backupProblems = new Map<string, string>();
        const turns = new Map<string, Turn>();
        const joinTurn = (id: string) =>
          Effect.sync(() => {
            const turn = turns.get(id) ?? { lock: Semaphore.makeUnsafe(1), waiting: 0 };
            turn.waiting += 1;
            turns.set(id, turn);
            return turn;
          });
        const leaveTurn = (id: string, turn: Turn) =>
          Effect.sync(() => {
            turn.waiting -= 1;
            if (turn.waiting === 0) {
              turns.delete(id);
            }
          });
        const inTurn =
          (id: string) =>
          <A, E, R>(write: Effect.Effect<A, E, R>) =>
            Effect.acquireUseRelease(
              joinTurn(id),
              ({ lock }) => lock.withPermit(write),
              (turn) => leaveTurn(id, turn),
            );
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            for (const book of open.values()) {
              book.client.close();
            }
            open.clear();
          }),
        );

        const info = (book: Book): BookInfo => {
          const known = { id: book.id, name: readSettings(book.db).name, file: book.file };
          const backupProblem = backupProblems.get(book.id);
          return backupProblem === undefined ? known : { ...known, backupProblem };
        };

        const backUp = ({ id, client }: Book): Effect.Effect<void> =>
          tryStorage(`Could not back up the book ${id}`, () => {
            const warning = backUpDaily(client, home, id);
            if (warning === null) {
              backupProblems.delete(id);
            } else if (backupProblems.get(id) !== warning) {
              backupProblems.set(id, warning);
              runHere(Effect.logWarning(`The backups of the book ${id}: ${warning}`));
            }
          }).pipe(
            Effect.tapError(({ message, cause }) =>
              Effect.sync(() =>
                backupProblems.set(id, `The latest backup failed: ${reasonOf(cause)}`),
              ).pipe(Effect.andThen(Effect.logError(message, cause))),
            ),
            Effect.ignore,
          );

        const forget = (id: string) => {
          open.get(id)?.client.close();
          open.delete(id);
        };

        const logSetAside = (id: string, aside: string | null) => {
          if (aside !== null) {
            runHere(
              Effect.logWarning(
                `The file of the book ${id} was replaced while reeve had it open. The journal of the old file is not part of the new one and is now ${aside}`,
              ),
            );
          }
        };

        const openFile = (id: string, file: string, purpose: "existing" | "new") => {
          const isThere = existsSync(file);
          if (!isThere && purpose === "existing") {
            throw new Error(`${file} is gone`);
          }
          const asides = [isThere ? null : createBookFile(file), setAsideWalOfReplacedBook(file)];
          const identity = fileIdentity(file);
          const { db, client } = openDatabase(file, () => {
            refuseUpdateFromACheckout(home, process.env);
            backUpBeforeUpdate(file, home, id);
          });
          if (identity !== null) {
            rememberWal(file, identity);
          }
          const report = (message: string, cause: unknown) => {
            runHere(Effect.logError(`The book ${id}: ${message}`, cause));
          };
          const authors = noStepAuthors();
          const book = { id, file, db, client, identity, authors, caller: null, report };
          return { book, asides };
        };

        const handle = (id: string, purpose: "existing" | "new" = "existing"): Book => {
          const file = bookFile(home, id);
          const found = fileIdentity(file);
          const known = open.get(id);
          refuseEmptiedFile(file);
          if (known !== undefined && known.identity === found) {
            return known;
          }
          forget(id);
          const existed = found !== null;
          if (!existed && purpose === "existing") {
            throw new Error(`${file} is gone`);
          }
          const { book, asides } = whileLocked(file, () => openFile(id, file, purpose));
          for (const aside of asides) {
            logSetAside(id, aside);
          }
          if (existed) {
            runHere(backUp(book));
          }
          try {
            initializeDashboards(book);
          } catch (error) {
            book.client.close();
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

        const runHourly = Effect.fnUntraced(function* runHourly(id: string) {
          if (!existsSync(bookFile(home, id))) {
            forget(id);
            return;
          }
          const failed = `Could not run the schedules of ${id}`;
          const book = yield* tryStorage(failed, () => handle(id));
          yield* backUp(book);
          if (yield* tryStorage(failed, () => advance(book))) {
            yield* PubSub.publish(pubsub, { book: id });
          }
        });

        yield* Effect.forkScoped(
          Effect.suspend(() =>
            Effect.forEach([...open.keys()], (id) =>
              inTurn(id)(runHourly(id)).pipe(
                Effect.catch((error) => Effect.logError(error.message, error.cause)),
              ),
            ),
          ).pipe(
            Effect.repeat(Schedule.spaced(Duration.hours(1))),
            Effect.delay(Duration.hours(1)),
          ),
        );

        const infoOrProblem = (id: string): BookInfo => {
          try {
            return info(handle(id));
          } catch (error) {
            return { id, name: id, file: bookFile(home, id), problem: reasonOf(error) };
          }
        };

        const isDeletedWithBackups = (id: string) =>
          isBookId(id) && !hasBook(home, id) && listBackups(backupsDir(home, id)).length > 0;

        const problemsIn = (id: string): readonly string[] => {
          try {
            return problemsOf(handle(id).client);
          } catch (error) {
            return [`The book cannot be read: ${reasonOf(error)}`];
          }
        };

        const createSync = (input: OperationInput<"create_book">): BookValue => {
          const name = input.name.trim();
          if (name === "") {
            throw new InvalidRequest({ message: "A book needs a name" });
          }
          mkdirSync(booksDir(home), { recursive: true });
          const taken = new Set([...bookIds(home), ...backedUpIds(home)]);
          const base = slugify(name);
          let id = base;
          for (let n = 2; taken.has(id); n += 1) {
            id = `${base}-${n}`;
          }
          const book = handle(id, "new");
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

        const resolve: (
          id: string | undefined,
        ) => Effect.Effect<string, BookNotFound | StorageError> = Effect.fnUntraced(
          function* resolveBook(id) {
            if (id !== undefined) {
              if (!hasBook(home, id)) {
                return yield* new BookNotFound({ book: id });
              }
              return id;
            }
            const configured = readHomeConfig(home).defaultBook;
            if (configured !== undefined && hasBook(home, configured)) {
              return configured;
            }
            const [first] = bookIds(home);
            if (first !== undefined) {
              return first;
            }
            const created = yield* tryStorage("Could not create the first book", () =>
              createSync({ name: "My Budget" }),
            );
            return created.id;
          },
        );

        return Books.of({
          home,
          list: tryStorage("Could not list the books", () =>
            bookIds(home).map((id) => infoOrProblem(id)),
          ),
          create: Effect.fn("Books.create")((input: OperationInput<"create_book">) =>
            tryRefusable("Could not create the book", () => createSync(input)),
          ),
          open: Effect.fn("Books.open")((id: string | undefined) =>
            Effect.flatMap(resolve(id), (resolved) =>
              Effect.try({ try: () => handle(resolved), catch: unopened(resolved) }),
            ),
          ),
          describe,
          setDefault: Effect.fn("Books.setDefault")((id: string) =>
            Effect.flatMap(resolve(id), (resolved) =>
              tryStorage("Could not set the default book", () => {
                const book = info(handle(resolved));
                writeHomeConfig(home, { ...readHomeConfig(home), defaultBook: resolved });
                return book;
              }),
            ),
          ),
          check: Effect.fn("Books.check")((id: string) =>
            (isDeletedWithBackups(id) ? Effect.succeed(id) : resolve(id)).pipe(
              Effect.flatMap((resolved) =>
                tryStorage(`Could not check the book ${resolved}`, () => {
                  const problems = problemsIn(resolved);
                  return {
                    id: resolved,
                    file: bookFile(home, resolved),
                    ok: problems.length === 0,
                    problems,
                    backups: listBackups(backupsDir(home, resolved)),
                    backupProblem: backupProblems.get(resolved) ?? null,
                  };
                }),
              ),
            ),
          ),
          remove: Effect.fn("Books.remove")((id: string) =>
            inTurn(id)(
              Effect.flatMap(resolve(id), (resolved) =>
                tryStorage("Could not delete the book", () => {
                  forget(resolved);
                  backupProblems.delete(resolved);
                  whileLocked(bookFile(home, resolved), () => {
                    removeBookFiles(home, resolved);
                  });
                  const config = readHomeConfig(home);
                  if (config.defaultBook === resolved) {
                    writeHomeConfig(home, {});
                  }
                }),
              ),
            ),
          ),
          inTurn,
          changed: Effect.fn("Books.changed")((id: string) =>
            Effect.asVoid(PubSub.publish(pubsub, { book: id })),
          ),
          changes: Stream.fromPubSub(pubsub),
        });
      }),
    );
}
